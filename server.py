"""Local demo server. Start with: py server.py"""

import argparse
import json
import os
import re
import threading
import uuid

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit


ROOT = Path(__file__).resolve().parent
CATALOG = ROOT / "rigs" / "catalog.json"

LOCK = threading.Lock()
MAX_SCAN_BYTES = 2 * 1024**3


# Read the saved rig, part and scan list.
def read_catalog():
    return json.loads(CATALOG.read_text(encoding="utf-8"))


# Write a complete temporary file before replacing the catalog.
def save_catalog(data):
    temporary = CATALOG.with_suffix(".json.tmp")

    temporary.write_text(
        json.dumps(data, indent=4, ensure_ascii=False) + "\n",
        encoding="utf-8"
    )

    os.replace(temporary, CATALOG)


# Generate a unique ID that is also safe to use in folder names.
def new_id(title):
    slug = re.sub(
        r"[^a-z0-9]+",
        "-",
        title.lower()
    ).strip("-")[:50] or "item"

    return f"{slug}-{uuid.uuid4().hex[:10]}"


def find_rig(catalog, rig_id):
    rig = next(
        (item for item in catalog["rigs"] if item["id"] == rig_id),
        None
    )

    if rig is None:
        raise ValueError("Rig not found.")

    return rig


def find_part(catalog, rig_id, part_id):
    rig = find_rig(catalog, rig_id)

    part = next(
        (item for item in rig["parts"] if item["id"] == part_id),
        None
    )

    if part is None:
        raise ValueError("Part not found.")

    return part


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    # Send a JSON response back to the webpage.
    def reply(self, status, data):
        body = json.dumps(data).encode("utf-8")

        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(body)

    # GET requests read the catalog or serve the website files.
    def do_GET(self):
        path = urlsplit(self.path).path

        if path == "/api/catalog":
            try:
                with LOCK:
                    catalog = read_catalog()

                return self.reply(200, catalog)

            except (OSError, ValueError):
                return self.reply(500, {
                    "error": "Cannot read rigs/catalog.json. Check its contents."
                })

        # Keep file requests inside the project and hide dotfiles.
        target = Path(self.translate_path(self.path)).resolve()

        if not target.is_relative_to(ROOT):
            return self.send_error(403)

        relative = target.relative_to(ROOT)

        if any(piece.startswith(".") for piece in relative.parts):
            return self.send_error(403)

        if target.is_dir() and not (target / "index.html").is_file():
            return self.send_error(403, "Folder listings are disabled")

        super().do_GET()

    # POST requests save a rig, part or scan.
    def do_POST(self):
        host = self.headers.get("Host", "")

        allowed_hosts = {
            f"127.0.0.1:{self.server.server_port}",
            f"localhost:{self.server.server_port}"
        }

        if host not in allowed_hosts:
            return self.reply(403, {
                "error": "Use this server's localhost URL."
            })

        origin = self.headers.get("Origin")

        if origin and origin != f"http://{host}":
            return self.reply(403, {
                "error": "Open the webpage on this local server before saving."
            })

        if self.headers.get("X-Local-Catalog") != "1":
            return self.reply(403, {
                "error": "Missing local catalog request header."
            })

        route = urlsplit(self.path)

        try:
            length = int(self.headers.get("Content-Length", "-1"))

            if length < 0:
                raise ValueError("A request length is required.")

            if route.path == "/api/scans":
                return self.save_scan(
                    parse_qs(route.query),
                    length
                )

            if route.path not in (
                "/api/rigs",
                "/api/parts",
                "/api/scans/delete"
            ):
                return self.reply(404, {
                    "error": "Unknown action."
                })

            if length > 8192:
                return self.reply(413, {
                    "error": "The name request is too large."
                })

            data = json.loads(self.rfile.read(length))

            if route.path == "/api/scans/delete":
                try:
                    return self.delete_scan(data)
                except OSError:
                    return self.reply(500, {
                        "error": (
                            "Could not delete the scan. Check folder permissions "
                            "and available disk space."
                        )
                    })

            title = data.get("title", "")

            if (
                not isinstance(title, str)
                or not title.strip()
                or len(title.strip()) > 80
            ):
                raise ValueError("Enter a name between 1 and 80 characters.")

            title = title.strip()

            with LOCK:
                catalog = read_catalog()

                if route.path == "/api/rigs":
                    items = catalog["rigs"]

                    item = {
                        "id": new_id(title),
                        "title": title,
                        "thumbnail": "../style/rig-placeholder.svg",
                        "parts": []
                    }

                else:
                    rig = find_rig(catalog, data.get("rig"))
                    items = rig["parts"]

                    item = {
                        "id": new_id(title),
                        "title": title,
                        "scans": []
                    }

                if any(
                    existing["title"].casefold() == title.casefold()
                    for existing in items
                ):
                    raise ValueError("That name already exists here.")

                items.append(item)
                save_catalog(catalog)

            return self.reply(201, item)

        except (ValueError, TypeError, KeyError, AttributeError) as error:
            return self.reply(400, {
                "error": str(error)
            })

        except OSError:
            return self.reply(500, {
                "error": (
                    "Could not save locally. Check folder permissions "
                    "and available disk space."
                )
            })

    # Delete a scan only when it is referenced by the requested part.
    def delete_scan(self, data):
        rig_id = data.get("rig")
        part_id = data.get("part")
        file_reference = data.get("file")

        if not all(
            isinstance(value, str) and value
            for value in (rig_id, part_id, file_reference)
        ):
            raise ValueError("A rig, part, and scan file are required.")

        with LOCK:
            catalog = read_catalog()
            part = find_part(catalog, rig_id, part_id)
            entries = part["scans"]
            entry_index = next(
                (
                    index for index, entry in enumerate(entries)
                    if entry.get("file") == file_reference
                ),
                None
            )

            if entry_index is None:
                return self.reply(404, {
                    "error": "That scan is no longer in the catalog."
                })

            reference = urlsplit(file_reference)

            if (
                reference.scheme
                or reference.netloc
                or reference.query
                or reference.fragment
            ):
                raise ValueError("Invalid scan file path.")

            target = (
                ROOT / "pages" / unquote(reference.path)
            ).resolve()
            samples_root = (ROOT / "samples").resolve()

            if not target.is_relative_to(samples_root):
                raise ValueError(
                    "Only scan files inside the samples folder can be deleted."
                )

            if target.exists() and not target.is_file():
                raise ValueError("The scan path is not a file.")

            staged_file = None

            if target.is_file():
                staged_file = target.with_name(
                    f".{target.name}.{uuid.uuid4().hex}.deleting"
                )
                target.replace(staged_file)

            del entries[entry_index]

            try:
                save_catalog(catalog)
            except Exception:
                if staged_file and staged_file.exists():
                    staged_file.replace(target)
                raise

            warning = None

            if staged_file:
                try:
                    staged_file.unlink()
                except OSError:
                    warning = (
                        "The scan was removed from the catalog, but its "
                        "file could not be permanently deleted."
                    )

        result = {"deleted": True}

        if warning:
            result["warning"] = warning

        return self.reply(200, result)

    # Copy an uploaded E57 into this part's scan folder.
    def save_scan(self, query, length):
        rig_id = query.get("rig", [""])[0]
        part_id = query.get("part", [""])[0]
        filename = query.get("name", [""])[0]

        if (
            not filename
            or "/" in filename
            or "\\" in filename
            or not filename.lower().endswith(".e57")
        ):
            raise ValueError("Choose an .e57 file.")

        if length < 48:
            raise ValueError("This file is too small to be an E57 scan.")

        if length > MAX_SCAN_BYTES:
            return self.reply(413, {
                "error": "The demo supports scans up to 2 GiB per file."
            })

        with LOCK:
            find_part(read_catalog(), rig_id, part_id)

        if not all(
            re.fullmatch(r"[a-zA-Z0-9_-]+", value)
            for value in (rig_id, part_id)
        ):
            raise ValueError("Invalid rig or part ID.")

        folder = ROOT / "samples" / rig_id / part_id

        if not folder.resolve().is_relative_to(ROOT):
            raise ValueError("Invalid scan folder.")

        folder.mkdir(parents=True, exist_ok=True)

        stored_name = new_id(Path(filename).stem) + ".e57"
        destination = folder / stored_name
        temporary = destination.with_suffix(".uploading")

        entry = {
            "title": Path(filename).stem,
            "file": "../" + destination.relative_to(ROOT).as_posix()
        }

        try:
            # Read in chunks instead of holding the whole upload in memory.
            with temporary.open("xb") as stream:
                signature = self.rfile.read(8)

                if signature != b"ASTM-E57":
                    raise ValueError("This file does not have an E57 header.")

                stream.write(signature)
                remaining = length - 8

                while remaining:
                    chunk = self.rfile.read(
                        min(1024 * 1024, remaining)
                    )

                    if not chunk:
                        raise ValueError("The upload stopped before completion.")

                    stream.write(chunk)
                    remaining -= len(chunk)

            os.replace(temporary, destination)

            with LOCK:
                catalog = read_catalog()
                part = find_part(catalog, rig_id, part_id)

                part["scans"].append(entry)
                save_catalog(catalog)

        except Exception:
            temporary.unlink(missing_ok=True)
            destination.unlink(missing_ok=True)
            raise

        return self.reply(201, entry)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()

    if not CATALOG.is_file():
        raise SystemExit("Missing rigs/catalog.json.")

    read_catalog()

    with ThreadingHTTPServer(
        ("127.0.0.1", args.port),
        Handler
    ) as server:
        print(
            f"Open http://127.0.0.1:{args.port}/pages/index.html",
            flush=True
        )
        print("Keep this terminal running. Ctrl+C stops it.", flush=True)

        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")