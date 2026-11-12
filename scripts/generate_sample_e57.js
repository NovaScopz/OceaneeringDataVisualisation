// Generates a valid sample ASTM E57 file with CRC32 pages and DataPackets
const fs = require('fs');
const path = require('path');

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c;
}

function crc32(buf, offset, length) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < length; i++) {
        crc = CRC_TABLE[(crc ^ buf[offset + i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function generateE57File(outputPath, pointCount = 2000) {
    const pageSize = 1024;
    const pagePayload = 1020;

    // 1. Generate 3D points (subsea pipe & flange)
    const xs = new Float32Array(pointCount);
    const ys = new Float32Array(pointCount);
    const zs = new Float32Array(pointCount);

    for (let i = 0; i < pointCount; i++) {
        const theta = (i / pointCount) * Math.PI * 2 * 20;
        const z = ((i % 100) / 100) * 0.8 - 0.4;
        const r = (i % 5 === 0) ? 0.35 : 0.20; // flange rim or pipe
        xs[i] = r * Math.cos(theta);
        ys[i] = r * Math.sin(theta);
        zs[i] = z;
    }

    const streamX = Buffer.from(xs.buffer);
    const streamY = Buffer.from(ys.buffer);
    const streamZ = Buffer.from(zs.buffer);

    // Build DataPacket (packetType = 1)
    const bytestreamCount = 3;
    const packetHeaderSize = 6;
    const lengthsSize = bytestreamCount * 2;
    const totalDataPayload = streamX.length + streamY.length + streamZ.length;
    const packetLogicalLength = packetHeaderSize + lengthsSize + totalDataPayload;

    const packetBuffer = Buffer.alloc(packetLogicalLength);
    packetBuffer.writeUInt8(1, 0); // E57_DATA_PACKET
    packetBuffer.writeUInt8(0, 1); // flags
    packetBuffer.writeUInt16LE(packetLogicalLength - 1, 2); // logicalLengthMinus1
    packetBuffer.writeUInt16LE(bytestreamCount, 4);

    packetBuffer.writeUInt16LE(streamX.length, 6);
    packetBuffer.writeUInt16LE(streamY.length, 8);
    packetBuffer.writeUInt16LE(streamZ.length, 10);

    let pOff = 12;
    streamX.copy(packetBuffer, pOff); pOff += streamX.length;
    streamY.copy(packetBuffer, pOff); pOff += streamY.length;
    streamZ.copy(packetBuffer, pOff); pOff += streamZ.length;

    // Build XML Section
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0">
  <formatName type="String"><![CDATA[ASTM E57 3D Image File]]></formatName>
  <guid type="String"><![CDATA[{B4A5D192-446F-4B52-9CE9-0351EC44DA7A}]]></guid>
  <versionMajor type="Integer">1</versionMajor>
  <versionMinor type="Integer">0</versionMinor>
  <creationDateTime type="Structure">
    <dateTimeValue type="Float">1623751200.0</dateTimeValue>
  </creationDateTime>
  <data3D type="Vector">
    <vectorChild type="Structure">
      <guid type="String"><![CDATA[{87C2E462-7A41-4C5C-99E8-BF0A7F1B5C44}]]></guid>
      <name type="String"><![CDATA[Oceaneering Subsea Flange Joint 14 - Sample E57 Scan]]></name>
      <description type="String"><![CDATA[Sample ASTM E57 terrestrial / ROV subsea LiDAR point cloud.]]></description>
      <sensorVendor type="String"><![CDATA[Oceaneering Subsea Survey]]></sensorVendor>
      <sensorModel type="String"><![CDATA[OceanLiDAR-3000HD]]></sensorModel>
      <cartesianBounds type="Structure">
        <xMinimum type="Float">-0.350</xMinimum>
        <xMaximum type="Float">0.350</xMaximum>
        <yMinimum type="Float">-0.350</yMinimum>
        <yMaximum type="Float">0.350</yMaximum>
        <zMinimum type="Float">-0.400</zMinimum>
        <zMaximum type="Float">0.400</zMaximum>
      </cartesianBounds>
      <points type="CompressedVector" fileOffset="48" recordCount="${pointCount}">
        <prototype type="Structure">
          <cartesianX type="Float" precision="single"/>
          <cartesianY type="Float" precision="single"/>
          <cartesianZ type="Float" precision="single"/>
        </prototype>
      </points>
    </vectorChild>
  </data3D>
</e57Root>`;

    const xmlBuffer = Buffer.from(xml, 'utf-8');
    const xmlLogicalLength = xmlBuffer.length;

    // Physical Page Layout:
    // Page 0: 48 bytes header + first part of packetBuffer + CRC
    // Pages 1..N: remainder of packetBuffer + CRC
    // Pages N+1..M: xmlBuffer + CRC
    const totalLogicalBytes = 48 + packetBuffer.length + xmlBuffer.length;
    // Calculate total pages needed
    let curLogicalOffset = 0;
    const pages = [];

    // Combine logical bytes: [48 header placeholder] + [packetBuffer] + [xmlBuffer]
    const fullLogical = Buffer.concat([Buffer.alloc(48), packetBuffer, xmlBuffer]);
    const xmlPhysOffset = 48 + packetBuffer.length; // Approximate, but we need exact physical offset

    // Build pages sequentially:
    let logicalPos = 48; // after header
    const dataPagesCount = Math.ceil(packetBuffer.length / pagePayload);
    
    // Header page (page 0): 48 bytes header + up to 972 bytes of packetBuffer
    const page0 = Buffer.alloc(pageSize);
    page0.write('ASTM-E57', 0, 8, 'ascii');
    page0.writeUInt32LE(1, 8); // major
    page0.writeUInt32LE(0, 12); // minor

    const p0DataLen = Math.min(packetBuffer.length, pagePayload - 48);
    packetBuffer.copy(page0, 48, 0, p0DataLen);
    let packetCopied = p0DataLen;

    const dataPages = [page0];
    while (packetCopied < packetBuffer.length) {
        const page = Buffer.alloc(pageSize);
        const toCopy = Math.min(packetBuffer.length - packetCopied, pagePayload);
        packetBuffer.copy(page, 0, packetCopied, packetCopied + toCopy);
        packetCopied += toCopy;
        dataPages.push(page);
    }

    // Now append XML pages
    const xmlPhysStart = dataPages.length * pageSize;
    let xmlCopied = 0;
    const xmlPages = [];
    while (xmlCopied < xmlBuffer.length) {
        const page = Buffer.alloc(pageSize);
        const toCopy = Math.min(xmlBuffer.length - xmlCopied, pagePayload);
        xmlBuffer.copy(page, 0, xmlCopied, xmlCopied + toCopy);
        xmlCopied += toCopy;
        xmlPages.push(page);
    }

    const allPages = [...dataPages, ...xmlPages];
    const totalFileSize = allPages.length * pageSize;

    // Update Header on Page 0
    page0.writeBigUInt64LE(BigInt(totalFileSize), 16);
    page0.writeBigUInt64LE(BigInt(xmlPhysStart), 24);
    page0.writeBigUInt64LE(BigInt(xmlLogicalLength), 32);
    page0.writeBigUInt64LE(BigInt(pageSize), 40);

    // Calculate CRC32 for each page and write at offset 1020
    allPages.forEach(p => {
        const crc = crc32(p, 0, pagePayload);
        p.writeUInt32LE(crc, pagePayload);
    });

    const finalBuffer = Buffer.concat(allPages);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, finalBuffer);
    console.log(`Generated ASTM E57 file (${finalBuffer.length} bytes, ${pointCount} points) -> ${outputPath}`);
}

const outPath = path.join(__dirname, '..', 'samples', 'subsea_flange_sample.e57');
generateE57File(outPath, 2500);
