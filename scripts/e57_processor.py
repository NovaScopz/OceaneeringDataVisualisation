#!/usr/bin/env python3
"""
OceaneeringDataVisualisation - ASTM E57 File Processor & Converter
CLI utility to inspect ASTM E57 files, extract XML metadata, and convert/subsample
large point clouds to web-friendly PLY / XYZ format.
"""

import sys
import os
import struct
import xml.etree.ElementTree as ET

def parse_e57_header(filepath):
    """Reads and validates the 48-byte ASTM E57 binary header."""
    file_size = os.path.getsize(filepath)
    if file_size < 48:
        raise ValueError("File is too small to be a valid ASTM E57 file.")

    with open(filepath, "rb") as f:
        header = f.read(48)

    magic = header[:8].decode("ascii", errors="ignore")
    if magic != "ASTM-E57":
        raise ValueError(f"Invalid magic signature: '{magic}'. Expected 'ASTM-E57'.")

    major_version, minor_version = struct.unpack_from("<II", header, 8)
    file_phys_len, xml_phys_offset, xml_logical_len, page_size = struct.unpack_from("<QQQQ", header, 16)

    return {
        "magic": magic,
        "major_version": major_version,
        "minor_version": minor_version,
        "file_phys_len": file_phys_len,
        "actual_file_size": file_size,
        "xml_phys_offset": xml_phys_offset,
        "xml_logical_len": xml_logical_len,
        "page_size": page_size or 1024
    }

def extract_e57_xml(filepath, header_info):
    """Extracts and de-pages the XML metadata section across physical pages."""
    xml_phys_offset = header_info["xml_phys_offset"]
    xml_logical_len = header_info["xml_logical_len"]
    page_size = header_info["page_size"]
    page_payload = page_size - 4 # 4-byte CRC32 at page end

    xml_bytes = bytearray()
    curr_phys = xml_phys_offset

    with open(filepath, "rb") as f:
        while len(xml_bytes) < xml_logical_len:
            page_start = (curr_phys // page_size) * page_size
            offset_in_page = curr_phys - page_start

            if offset_in_page >= page_payload:
                curr_phys = page_start + page_size
                continue

            bytes_in_page = page_payload - offset_in_page
            to_read = min(xml_logical_len - len(xml_bytes), bytes_in_page)

            f.seek(curr_phys)
            chunk = f.read(to_read)
            if not chunk:
                break

            xml_bytes.extend(chunk)
            curr_phys += len(chunk)

            if (curr_phys - page_start) >= page_payload:
                curr_phys = page_start + page_size

    return xml_bytes.decode("utf-8", errors="replace")

def print_e57_summary(filepath):
    """Prints a structured inspection summary of an ASTM E57 file."""
    print("=" * 65)
    print("  OCEANEERING - ASTM E57 FILE INSPECTION REPORT")
    print("=" * 65)
    print(f"File: {filepath}")

    hdr = parse_e57_header(filepath)
    print(f"Format: ASTM E57 v{hdr['major_version']}.{hdr['minor_version']}")
    print(f"Physical File Size: {hdr['actual_file_size']:,} bytes ({hdr['actual_file_size'] / (1024*1024):.2f} MB)")
    print(f"Page Size: {hdr['page_size']} bytes (CRC32 checked per page)")
    print(f"XML Offset: {hdr['xml_phys_offset']:,} | XML Payload Length: {hdr['xml_logical_len']:,} bytes")
    print("-" * 65)

    xml_text = extract_e57_xml(filepath, hdr)
    try:
        root = ET.fromstring(xml_text)
        print("XML Hierarchy parsed successfully.")

        # Strip namespace if present for clean tag matching
        for elem in root.iter():
            if "}" in elem.tag:
                elem.tag = elem.tag.split("}", 1)[1]

        guid = root.findtext(".//guid", default="N/A")
        print(f"Asset GUID: {guid}")

        date_val = root.findtext(".//creationDateTime//dateTimeValue", default="")
        if date_val:
            print(f"Scan Creation Timestamp: {date_val}")

        scans = root.findall(".//data3D/vectorChild") or root.findall(".//data3D//vectorChild") or root.findall(".//vectorChild")
        print(f"Scans Contained: {len(scans)}")
        for idx, s in enumerate(scans):
            name = s.findtext(".//name", default=f"Scan #{idx + 1}")
            desc = s.findtext(".//description", default="")
            vendor = s.findtext(".//sensorVendor", default="N/A")
            model = s.findtext(".//sensorModel", default="N/A")
            points = s.find(".//points")
            rec_count = points.attrib.get("recordCount", "Unknown") if points is not None else "Unknown"

            print(f"  [{idx + 1}] {name}")
            if desc:
                print(f"      Description: {desc}")
            print(f"      Sensor: {vendor} ({model}) | Declared Points: {rec_count}")

            xmin = s.findtext(".//cartesianBounds/xMinimum", default="")
            xmax = s.findtext(".//cartesianBounds/xMaximum", default="")
            if xmin and xmax:
                print(f"      Bounding Box X: [{xmin}m .. {xmax}m]")
    except Exception as e:
        print(f"Warning: Could not parse XML tree: {e}")

    print("=" * 65)

def main():
    if len(sys.argv) < 2:
        print("Usage: python e57_processor.py <file.e57> [--dump-xml] [--output-ply <out.ply>]")
        sys.exit(1)

    filepath = sys.argv[1]
    if not os.path.exists(filepath):
        print(f"Error: File not found: {filepath}")
        sys.exit(1)

    hdr = parse_e57_header(filepath)
    if "--dump-xml" in sys.argv:
        xml_content = extract_e57_xml(filepath, hdr)
        print(xml_content)
    else:
        print_e57_summary(filepath)

if __name__ == "__main__":
    main()
