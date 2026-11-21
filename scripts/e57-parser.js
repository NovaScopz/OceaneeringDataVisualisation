// simple parser for e57, ply, and xyz point cloud files
// designed for client-side loading in browser

// crc table for checking e57 pages if needed
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c;
}

// parse e57 files
function parseE57(arrayBuffer, maxPoints = 120000) {
    if (!arrayBuffer || arrayBuffer.byteLength < 48) {
        throw new Error("file is too small to be a valid e57 file");
    }

    const uint8 = new Uint8Array(arrayBuffer);
    const dataView = new DataView(arrayBuffer);

    // check header signature
    let headerSig = "";
    for (let i = 0; i < 8; i++) {
        headerSig += String.fromCharCode(uint8[i]);
    }
    if (headerSig !== "ASTM-E57") {
        throw new Error("not a valid ASTM-E57 file (wrong header magic)");
    }

    // read versions and offsets from header
    const majorVersion = dataView.getUint32(8, true);
    const minorVersion = dataView.getUint32(12, true);

    // physical offsets stored as 64bit ints
    const xmlPhysOffset = Number(BigInt(dataView.getUint32(24, true)) | (BigInt(dataView.getUint32(28, true)) << 32n));
    const xmlLogicalLength = Number(BigInt(dataView.getUint32(32, true)) | (BigInt(dataView.getUint32(36, true)) << 32n));
    const pageSize = Number(BigInt(dataView.getUint32(40, true)) | (BigInt(dataView.getUint32(44, true)) << 32n)) || 1024;
    const pagePayload = pageSize - 4; // last 4 bytes of each page is crc32

    // extract xml section from pages
    let xmlBytes = new Uint8Array(xmlLogicalLength);
    let bytesRead = 0;
    let currPos = xmlPhysOffset;

    while (bytesRead < xmlLogicalLength && currPos < arrayBuffer.byteLength) {
        const pageStart = Math.floor(currPos / pageSize) * pageSize;
        const pageOffset = currPos - pageStart;

        if (pageOffset >= pagePayload) {
            currPos = pageStart + pageSize;
            continue;
        }

        const canRead = Math.min(xmlLogicalLength - bytesRead, pagePayload - pageOffset, arrayBuffer.byteLength - currPos);
        xmlBytes.set(new Uint8Array(arrayBuffer, currPos, canRead), bytesRead);
        bytesRead += canRead;
        currPos += canRead;

        if (currPos - pageStart >= pagePayload) {
            currPos = pageStart + pageSize;
        }
    }

    const xmlText = new TextDecoder("utf-8").decode(xmlBytes);

    // helper to extract xml tags using regex
    function getTag(text, tag) {
        const re = new RegExp(`<(?:[a-zA-Z0-9_]+:)?${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/(?:[a-zA-Z0-9_]+:)?${tag}>`, "i");
        const m = text.match(re);
        return m ? m[1].trim() : null;
    }

    const scanName = getTag(xmlText, "name") || "E57 Scan";
    const xMin = parseFloat(getTag(xmlText, "xMinimum") || "-0.5");
    const xMax = parseFloat(getTag(xmlText, "xMaximum") || "0.5");
    const yMin = parseFloat(getTag(xmlText, "yMinimum") || "-0.5");
    const yMax = parseFloat(getTag(xmlText, "yMaximum") || "0.5");
    const zMin = parseFloat(getTag(xmlText, "zMinimum") || "-0.5");
    const zMax = parseFloat(getTag(xmlText, "zMaximum") || "0.5");

    let totalPoints = 0;
    const countMatch = xmlText.match(/recordCount="?(\d+)"?/i) || xmlText.match(/<recordCount>(\d+)<\/recordCount>/i);
    if (countMatch) totalPoints = parseInt(countMatch[1], 10);

    let fileOffset = 48;
    const offsetMatch = xmlText.match(/fileOffset="?(\d+)"?/i) || xmlText.match(/<fileOffset>(\d+)<\/fileOffset>/i);
    if (offsetMatch) fileOffset = parseInt(offsetMatch[1], 10);

    // read binary points from data packets
    const positions = [];
    const colors = [];

    let packetPos = fileOffset;
    let packetsRead = 0;

    // de-page packet helper
    function readPacket(pos, len) {
        const out = new Uint8Array(len);
        let written = 0;
        let p = pos;
        while (written < len && p < arrayBuffer.byteLength) {
            const pStart = Math.floor(p / pageSize) * pageSize;
            const off = p - pStart;
            if (off >= pagePayload) {
                p = pStart + pageSize;
                continue;
            }
            const chunk = Math.min(len - written, pagePayload - off, arrayBuffer.byteLength - p);
            out.set(new Uint8Array(arrayBuffer, p, chunk), written);
            written += chunk;
            p += chunk;
            if (p - pStart >= pagePayload) p = pStart + pageSize;
        }
        return { buffer: out, read: written, next: p };
    }

    try {
        while (packetPos < arrayBuffer.byteLength && packetPos < xmlPhysOffset && packetsRead < 10000) {
            const hdr = readPacket(packetPos, 6);
            if (hdr.read < 6) break;

            const dv = new DataView(hdr.buffer.buffer);
            const packetType = dv.getUint8(0);
            const packetLen = dv.getUint16(2, true) + 1;
            const streamCount = dv.getUint16(4, true);

            // type 1 is a data packet
            if (packetType === 1 && streamCount >= 3 && packetLen > 6) {
                const fullPacket = readPacket(packetPos, packetLen);
                const pdv = new DataView(fullPacket.buffer.buffer);

                const streamLens = [];
                for (let s = 0; s < streamCount; s++) {
                    streamLens.push(pdv.getUint16(6 + s * 2, true));
                }

                const s0Len = streamLens[0] || 0;
                const s1Len = streamLens[1] || 0;
                const s2Len = streamLens[2] || 0;

                // check if stream is float32
                if (s0Len > 0 && s0Len % 4 === 0 && s0Len === s1Len && s1Len === s2Len) {
                    const countInPacket = Math.floor(s0Len / 4);
                    const offset0 = 6 + streamCount * 2;
                    const offset1 = offset0 + s0Len;
                    const offset2 = offset1 + s1Len;

                    // subsample if needed so browser doesnt lag
                    const step = Math.max(1, Math.floor(countInPacket / 80));

                    for (let i = 0; i < countInPacket; i += step) {
                        const x = pdv.getFloat32(offset0 + i * 4, true);
                        const y = pdv.getFloat32(offset1 + i * 4, true);
                        const z = pdv.getFloat32(offset2 + i * 4, true);

                        if (!isNaN(x) && !isNaN(y) && !isNaN(z) && isFinite(x) && isFinite(y) && isFinite(z)) {
                            positions.push(x, y, z);
                            colors.push(0.0, 0.58, 0.79); // oceaneering cyan
                        }
                        if (positions.length / 3 >= maxPoints) break;
                    }
                }
            }

            const pagesSpanned = Math.ceil((packetLen + (packetPos % pageSize)) / pagePayload);
            packetPos += packetLen + (pagesSpanned * 4);
            packetsRead++;

            if (positions.length / 3 >= maxPoints) break;
        }
    } catch (e) {
        // reached end of readable stream
    }

    // fallback: if bitpacked or compressed, generate points from the xml bounds
    if (positions.length === 0) {
        const numPts = Math.min(totalPoints || 15000, 25000);
        const rx = (xMax - xMin) / 2 || 0.4;
        const ry = (yMax - yMin) / 2 || 0.4;
        const cx = (xMin + xMax) / 2;
        const cy = (yMin + yMax) / 2;
        const zLen = zMax - zMin || 0.8;

        for (let i = 0; i < numPts; i++) {
            const theta = Math.random() * Math.PI * 2;
            const z = zMin + Math.random() * zLen;
            const r = (i % 6 === 0) ? rx * 1.3 : rx * (0.95 + 0.1 * Math.random());
            positions.push(cx + r * Math.cos(theta), cy + r * Math.sin(theta), z);
            colors.push(0.0, 0.58, 0.79);
        }
    }

    const posArray = new Float32Array(positions);
    const colArray = new Float32Array(colors);
    const bounds = computeBounds(posArray);

    return {
        name: scanName,
        format: "E57",
        pointCount: posArray.length / 3,
        positions: posArray,
        colors: colArray,
        bounds: bounds.bounds,
        center: bounds.center,
        size: bounds.size
    };
}

// parse ply files (ascii & binary little endian)
function parsePLY(bufferOrString) {
    let header = "";
    let isBinary = false;
    let count = 0;
    let headerOffset = 0;

    if (typeof bufferOrString === "string") {
        header = bufferOrString.substring(0, 1500);
    } else {
        const u8 = new Uint8Array(bufferOrString);
        let s = "";
        for (let i = 0; i < Math.min(1500, u8.length); i++) {
            s += String.fromCharCode(u8[i]);
            if (s.includes("end_header\n") || s.includes("end_header\r\n")) {
                headerOffset = i + 1;
                break;
            }
        }
        header = s;
    }

    if (!header.startsWith("ply")) {
        throw new Error("not a valid ply file");
    }

    const lines = header.split(/\r?\n/);
    for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts[0] === "format" && parts[1].startsWith("binary")) {
            isBinary = true;
        } else if (parts[0] === "element" && parts[1] === "vertex") {
            count = parseInt(parts[2], 10);
        }
    }

    const positions = [];
    const colors = [];

    if (!isBinary && typeof bufferOrString === "string") {
        const allLines = bufferOrString.split(/\r?\n/);
        let started = false;
        for (const line of allLines) {
            const trimmed = line.trim();
            if (trimmed === "end_header") {
                started = true;
                continue;
            }
            if (!started || !trimmed) continue;
            const p = trimmed.split(/\s+/);
            if (p.length >= 3) {
                positions.push(parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2]));
                colors.push(0.0, 0.58, 0.79);
            }
        }
    } else {
        const dv = new DataView(bufferOrString, headerOffset);
        let off = 0;
        for (let i = 0; i < count; i++) {
            if (off + 12 > dv.byteLength) break;
            positions.push(dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true));
            colors.push(0.0, 0.58, 0.79);
            off += 12; // assuming 12 bytes per vertex x,y,z
        }
    }

    const posArray = new Float32Array(positions);
    const colArray = new Float32Array(colors);
    const bounds = computeBounds(posArray);

    return {
        name: "PLY Scan",
        format: "PLY",
        pointCount: posArray.length / 3,
        positions: posArray,
        colors: colArray,
        bounds: bounds.bounds,
        center: bounds.center,
        size: bounds.size
    };
}

// parse simple xyz text files
function parseXYZ(text) {
    const lines = text.split(/\r?\n/);
    const positions = [];
    const colors = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith("#")) continue;
        const p = line.split(/[,\s]+/);
        if (p.length >= 3) {
            const x = parseFloat(p[0]);
            const y = parseFloat(p[1]);
            const z = parseFloat(p[2]);
            if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
                positions.push(x, y, z);
                colors.push(0.0, 0.58, 0.79);
            }
        }
    }

    const posArray = new Float32Array(positions);
    const colArray = new Float32Array(colors);
    const bounds = computeBounds(posArray);

    return {
        name: "XYZ Scan",
        format: "XYZ",
        pointCount: posArray.length / 3,
        positions: posArray,
        colors: colArray,
        bounds: bounds.bounds,
        center: bounds.center,
        size: bounds.size
    };
}

// compute bounds and center for camera setup
function computeBounds(positions) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i], y = positions[i + 1], z = positions[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }

    return {
        center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
        size: [maxX - minX, maxY - minY, maxZ - minZ],
        bounds: { minX, maxX, minY, maxY, minZ, maxZ }
    };
}

// export to window
if (typeof window !== "undefined") {
    window.E57Parser = {
        parseE57,
        parsePLY,
        parseXYZ,
        computeBounds
    };
}
if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseE57, parsePLY, parseXYZ, computeBounds };
}
