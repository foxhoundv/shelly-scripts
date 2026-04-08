/**
 * Shelly BLU RC Button 4 -> Shelly Pro 4PM
 * -------------------------------------------------
 * Button 1 (single press): Toggle Channel 1
 * Button 2 (single press): Toggle Channel 2
 * Button 3 (single press): Toggle Channel 3
 * Button 4 (single press): Toggle Channel 4
 *
 * SETUP:
 *  1. Install this script on your Shelly Pro 4PM.
 *  2. Replace BLU_MAC below with your BLU RC Button 4 MAC address.
 *     (Find it in the Shelly app -> device info, or via BLE Debug app.)
 *  3. Channel IDs are fixed at 0, 1, 2, and 3 for the four relay outputs.
 *  4. Enable Bluetooth on the Pro 4PM (Settings -> Bluetooth).
 *  5. Save and run the script. Enable "Run on startup".
 *
 * NOTES:
 *  - Single press BLE value (BTHome 0x3a): 0x01
 *  - The RC Button 4 sends a [btn1, btn2, btn3, btn4] array; only one is
 *    non-zero per event. We check each button value independently.
 *  - A duplicate-packet filter (pid + mac) prevents double-firing.
 */

// =======================================
//  CHANGE THESE VALUES
// =======================================

let BLU_MAC = "aa:bb:cc:dd:ee:ff"; // MAC address of your BLU RC Button 4

// =======================================
//  Internal constants (do not change)
// =======================================

let SW1_ID = 0;
let SW2_ID = 1;
let SW3_ID = 2;
let SW4_ID = 3;

let BTHOME_UUID = "fcd2";
let SINGLE_PRESS = 0x01; // BTHome button value for a single press
let DOUBLE_PRESS = 0x02; // BTHome button value for a double press
let TRIPLE_PRESS = 0x03; // BTHome button value for a triple press
let LONG_HOLD = 0x04;    // BTHome button value for a long hold

// Last seen packet ID and MAC for duplicate-packet filtering
let lastPid = -1;
let lastMac = "";

// ---------------------------------------
//  Minimal BTHome parser
//  Returns an object with: pid, battery, button[] (array of 4)
// ---------------------------------------
function parseBTHome(data) {
  try {
    if (typeof data !== "string" || data.length < 2) return null;

    let result = { pid: -1, battery: -1, button: [0, 0, 0, 0] };
    let btnIndex = 0;
    let i = 1;

    while (i < data.length) {
      let objId = data.at(i);
      i++;

      if (objId === 0x00) {
        result.pid = data.at(i);
        i += 1;
      } else if (objId === 0x01) {
        result.battery = data.at(i);
        i += 1;
      } else if (objId === 0x3a) {
        if (btnIndex < 4) {
          result.button[btnIndex] = data.at(i);
          btnIndex++;
        }
        i += 1;
      } else {
        i += 1;
      }
    }

    return result;
  } catch (e) {
    print("parseBTHome error:", e.message);
    return null;
  }
}

function setSwitch(switchId, onState) {
  Shelly.call("Switch.Set", { id: switchId, on: onState }, function (res, err_code, err_msg) {
    if (err_code !== 0) {
      print("Switch.Set error on ID", switchId, ":", err_msg);
      return;
    }
    print("Switch", switchId, onState ? "ON" : "OFF");
  });
}

function toggleSwitch(switchId) {
  Shelly.call("Switch.GetStatus", { id: switchId }, function (status, err_code, err_msg) {
    if (err_code !== 0 || !status) {
      print("Switch.GetStatus error on ID", switchId, ":", err_msg);
      return;
    }

    setSwitch(switchId, !status.output);
  });
}

function allOff() {
  setSwitch(SW1_ID, false);
  setSwitch(SW2_ID, false);
  setSwitch(SW3_ID, false);
  setSwitch(SW4_ID, false);
}

function toggleAllChannels() {
  toggleSwitch(SW1_ID);
  toggleSwitch(SW2_ID);
  toggleSwitch(SW3_ID);
  toggleSwitch(SW4_ID);
}

function onScan(event, result) {
  try {
    if (event !== BLE.Scanner.SCAN_RESULT) return;
    if (!result.addr || result.addr.toLowerCase() !== BLU_MAC.toLowerCase()) return;
    if (!result.service_data || !result.service_data[BTHOME_UUID]) return;

    let parsed = parseBTHome(result.service_data[BTHOME_UUID]);
    if (!parsed) return;

    if (parsed.pid === lastPid && result.addr === lastMac) return;
    lastPid = parsed.pid;
    lastMac = result.addr;

    print("BLU RC Button 4 | pid:", parsed.pid,
          "| battery:", parsed.battery, "%",
          "| buttons:", JSON.stringify(parsed.button));

    if (parsed.button[0] === SINGLE_PRESS) {
      print("-> Button 1 single press");
      toggleSwitch(SW1_ID);
    } else if (parsed.button[1] === SINGLE_PRESS) {
      print("-> Button 2 single press");
      toggleSwitch(SW2_ID);
    } else if (parsed.button[2] === SINGLE_PRESS) {
      print("-> Button 3 single press");
      toggleSwitch(SW3_ID);
    } else if (parsed.button[3] === SINGLE_PRESS) {
      print("-> Button 4 single press");
      toggleSwitch(SW4_ID);
      // Optional alternative (disabled by default):
      // Comment out toggleSwitch(SW4_ID); above and uncomment one of these lines.
      // allOff();
      // toggleAllChannels();
    }

    /*
    // Button 1 optional actions
    if (parsed.button[0] === DOUBLE_PRESS) {
      print("-> Button 1 double press");
      // setSwitch(SW1_ID, true);
    } else if (parsed.button[0] === TRIPLE_PRESS) {
      print("-> Button 1 triple press");
      // setSwitch(SW1_ID, false);
    } else if (parsed.button[0] === LONG_HOLD) {
      print("-> Button 1 long hold");
      // toggleAllChannels();
    }

    // Button 2 optional actions
    if (parsed.button[1] === DOUBLE_PRESS) {
      print("-> Button 2 double press");
      // setSwitch(SW2_ID, true);
    } else if (parsed.button[1] === TRIPLE_PRESS) {
      print("-> Button 2 triple press");
      // setSwitch(SW2_ID, false);
    } else if (parsed.button[1] === LONG_HOLD) {
      print("-> Button 2 long hold");
      // toggleAllChannels();
    }

    // Button 3 optional actions
    if (parsed.button[2] === DOUBLE_PRESS) {
      print("-> Button 3 double press");
      // setSwitch(SW3_ID, true);
    } else if (parsed.button[2] === TRIPLE_PRESS) {
      print("-> Button 3 triple press");
      // setSwitch(SW3_ID, false);
    } else if (parsed.button[2] === LONG_HOLD) {
      print("-> Button 3 long hold");
      // toggleAllChannels();
    }

    // Button 4 optional actions
    if (parsed.button[3] === DOUBLE_PRESS) {
      print("-> Button 4 double press");
      // setSwitch(SW4_ID, true);
    } else if (parsed.button[3] === TRIPLE_PRESS) {
      print("-> Button 4 triple press");
      // setSwitch(SW4_ID, false);
    } else if (parsed.button[3] === LONG_HOLD) {
      print("-> Button 4 long hold");
      // allOff();
    }
    */
  } catch (e) {
    print("onScan error:", e.message);
  }
}

function init() {
  let bleConfig = Shelly.getComponentConfig("ble");
  if (!bleConfig || !bleConfig.enable) {
    print("ERROR: Bluetooth is not enabled on this device.");
    print("Go to Settings -> Bluetooth and enable it, then restart the script.");
    return;
  }

  let scanParams = { duration_ms: BLE.Scanner.INFINITE_SCAN, active: true };

  if (BLE.Scanner.isRunning()) {
    BLE.Scanner.Subscribe(onScan);
    print("BLE scanner already running -> subscribed to scan results.");
  } else {
    let started = BLE.Scanner.Start(scanParams, onScan);
    if (!started) {
      print("ERROR: Failed to start BLE scanner.");
      return;
    }
    print("BLE scanner started.");
  }

  print("Listening for BLU RC Button 4 at MAC:", BLU_MAC);
  print("Controlling Shelly Pro 4PM relay channels:", SW1_ID, SW2_ID, SW3_ID, SW4_ID);
}

init();
