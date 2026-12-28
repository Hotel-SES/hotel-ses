const crypto = require("crypto");

const RUNS = [
  ["BLOCK_A", 1, 1002, 1052], ["BLOCK_A", 1, 1001, 1067], ["BLOCK_B", 1, 1070, 1120], ["BLOCK_B", 1, 1071, 1135],
  ["BLOCK_A", 2, 2002, 2052], ["BLOCK_A", 2, 2001, 2067], ["BLOCK_B", 2, 2070, 2120], ["BLOCK_B", 2, 2071, 2135],
  ["BLOCK_A", 3, 3002, 3052], ["BLOCK_A", 3, 3001, 3067], ["BLOCK_B", 3, 3070, 3118], ["BLOCK_B", 3, 3091, 3133],
];

const EXTRA = [["BLOCK_B", 3, 3077]];

const qrCode = (number, block) =>
  `QR-${number}-${crypto.createHash("sha256").update(`HOTEL_DOOR_${number}_${block}`).digest("hex").slice(0, 16)}`;

const room = (block, floor, n) => ({
  room_number: String(n),
  floor,
  block,
  is_occupied: false,
  cleaning_status: "CLEAN",
  qr_code_hash: qrCode(n, block),
});

function hotelRooms() {
  const rooms = [];
  for (const [block, floor, first, last] of RUNS)
    for (let n = first; n <= last; n += 2) if (n % 100 !== 13) rooms.push(room(block, floor, n));
  for (const [block, floor, n] of EXTRA) rooms.push(room(block, floor, n));
  return rooms.sort((a, b) => Number(a.room_number) - Number(b.room_number));
}

module.exports = { hotelRooms };
