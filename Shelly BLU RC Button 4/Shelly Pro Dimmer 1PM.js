/**
 * Shelly BLU RC Button 4 -> Shelly Pro Dimmer 1PM
 * -------------------------------------------------
 * Button 1 (single press): Lights off -> turn on at 100%  |  Lights on -> set to 100%
 * Button 2 (single press): Lights off -> turn on at 66%   |  Lights on -> set to 66%
 * Button 3 (single press): Lights off -> turn on at 33%   |  Lights on -> set to 33%
 * Button 4 (single press): Turn lights off
 *
 * SETUP:
 *  1. Install this script on your Shelly Pro Dimmer 1PM.
 *  2. Replace BLU_MAC below with your BLU RC Button 4's MAC address.
 *     (Find it in the Shelly app -> device info, or via the BLE Debug app.)
 *  3. LIGHT_ID is fixed internally at 0 (the Pro Dimmer 1PM has one light channel).
 *  4. Enable Bluetooth on the Pro Dimmer 1PM (Settings -> Bluetooth).
 *  5. Save and run the script. Enable "Run on startup".
 *
 * NOTES:
 *  - Single press BLE value (BTHome 0x3a): 0x01
 *  - The RC Button 4 sends a [btn1, btn2, btn3, btn4] array; only one is
 *    non-zero per event. We check each button's value independently.
 *  - A duplicate-packet filter (pid + mac) prevents double-firing.
 */

// =======================================
//  CHANGE THESE VALUES
// =======================================

let BLU_MAC   = "aa:bb:cc:dd:ee:ff"; // MAC address of your BLU RC Button 4

// =======================================
//  Internal constants (do not change)
// =======================================

let LIGHT_ID        = 0;              // Pro Dimmer 1PM fixed light channel
let BTHOME_UUID     = "fcd2";
let SINGLE_PRESS    = 0x01;           // BTHome button value for a single press
let DOUBLE_PRESS    = 0x02;           // BTHome button value for a double press
let TRIPLE_PRESS    = 0x03;           // BTHome button value for a triple press
let LONG_HOLD       = 0x04;           // BTHome button value for a long hold

// BTHome data-type sizes in bytes
let TYPE_SIZES = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 3, 5: 3 };

// Last seen packet ID and MAC for duplicate-packet filtering
let lastPid = -1;
let lastMac = "";

// ---------------------------------------
//  Minimal BTHome parser
//  Returns an object with: pid, battery, button[] (array of 4)
// ---------------------------------------
function parseBTHome(data) {
  try {
    // data is a raw byte string from the BLE scan result
    if (typeof data !== "string" || data.length < 2) return null;

    let result = { pid: -1, battery: -1, button: [0, 0, 0, 0] };
    let btnIndex = 0; // tracks which button slot we're filling
    let i = 1;        // skip the device info byte at index 0

    while (i < data.length) {
      let objId = data.at(i);
      i++;

      if (objId === 0x00) {
        // Packet ID (uint8)
        result.pid = data.at(i);
        i += 1;
      } else if (objId === 0x01) {
        // Battery (uint8, %)
        result.battery = data.at(i);
        i += 1;
      } else if (objId === 0x3a) {
        // Button event (uint8) — one per physical button
        if (btnIndex < 4) {
          result.button[btnIndex] = data.at(i);
          btnIndex++;
        }
        i += 1;
      } else {
        // Unknown/unsupported object — skip based on known type sizes
        // For safety, advance by 1 and keep going
        i += 1;
      }
    }

    return result;
  } catch (e) {
    print("parseBTHome error:", e.message);
    return null;
  }
}

// ───────────────────────────────────────
//  Set light brightness (and turn on if needed)
//  Uses Light.Set RPC — works on Pro Dimmer 1PM
// ───────────────────────────────────────
function setLight(brightness) {
  // Get current light state first, then act accordingly
  Shelly.call(
    "Light.GetStatus",
    { id: LIGHT_ID },
    function (status, err_code, err_msg) {
      if (err_code !== 0 || !status) {
        print("Light.GetStatus error:", err_msg);
        // Fallback: just set brightness and turn on
        Shelly.call("Light.Set", { id: LIGHT_ID, on: true, brightness: brightness });
        return;
      }

      let isOn = status.output; // true if light is currently on

      if (brightness === 0) {
        // Button 4: turn off
        Shelly.call("Light.Set", { id: LIGHT_ID, on: false });
        print("Light OFF");
      } else if (!isOn) {
        // Light is off → turn on at target brightness
        Shelly.call("Light.Set", { id: LIGHT_ID, on: true, brightness: brightness });
        print("Light was OFF → ON at", brightness, "%");
      } else {
        // Light is on → just change brightness (stay on)
        Shelly.call("Light.Set", { id: LIGHT_ID, on: true, brightness: brightness });
        print("Light was ON → brightness →", brightness, "%");
      }
    }
  );
}

// ───────────────────────────────────────
//  BLE scan callback
// ───────────────────────────────────────
function onScan(event, result) {
  try {
    // Only process completed scan results
    if (event !== BLE.Scanner.SCAN_RESULT) return;

    // Filter by MAC address
    if (!result.addr || result.addr.toLowerCase() !== BLU_MAC.toLowerCase()) return;

    // Must have BTHome service data
    if (!result.service_data || !result.service_data[BTHOME_UUID]) return;

    let parsed = parseBTHome(result.service_data[BTHOME_UUID]);
    if (!parsed) return;

    // Duplicate-packet guard (same pid from same mac = retransmit, ignore)
    if (parsed.pid === lastPid && result.addr === lastMac) return;
    lastPid = parsed.pid;
    lastMac = result.addr;

    print("BLU RC Button 4 | pid:", parsed.pid,
          "| battery:", parsed.battery, "%",
          "| buttons:", JSON.stringify(parsed.button));

    // ── Button actions (single press = 0x01) ──
    if (parsed.button[0] === SINGLE_PRESS) {
      print("→ Button 1 pressed");
      setLight(100);

    } else if (parsed.button[1] === SINGLE_PRESS) {
      print("→ Button 2 pressed");
      setLight(66);

    } else if (parsed.button[2] === SINGLE_PRESS) {
      print("→ Button 3 pressed");
      setLight(33);

    } else if (parsed.button[3] === SINGLE_PRESS) {
      print("→ Button 4 pressed");
      setLight(0);
    }

    // Optional actions (disabled by default):
    // Uncomment and customize any of the blocks below if you want to use
    // double press, triple press, or long hold for each button.

    /*
    // Button 1 optional actions
    if (parsed.button[0] === DOUBLE_PRESS) {
      print("→ Button 1 double pressed");
      // setLight(80);
    } else if (parsed.button[0] === TRIPLE_PRESS) {
      print("→ Button 1 triple pressed");
      // setLight(50);
    } else if (parsed.button[0] === LONG_HOLD) {
      print("→ Button 1 long hold");
      // setLight(10);
    }

    // Button 2 optional actions
    if (parsed.button[1] === DOUBLE_PRESS) {
      print("→ Button 2 double pressed");
      // setLight(75);
    } else if (parsed.button[1] === TRIPLE_PRESS) {
      print("→ Button 2 triple pressed");
      // setLight(40);
    } else if (parsed.button[1] === LONG_HOLD) {
      print("→ Button 2 long hold");
      // setLight(5);
    }

    // Button 3 optional actions
    if (parsed.button[2] === DOUBLE_PRESS) {
      print("→ Button 3 double pressed");
      // setLight(60);
    } else if (parsed.button[2] === TRIPLE_PRESS) {
      print("→ Button 3 triple pressed");
      // setLight(25);
    } else if (parsed.button[2] === LONG_HOLD) {
      print("→ Button 3 long hold");
      // setLight(1);
    }

    // Button 4 optional actions
    if (parsed.button[3] === DOUBLE_PRESS) {
      print("→ Button 4 double pressed");
      // setLight(100);
    } else if (parsed.button[3] === TRIPLE_PRESS) {
      print("→ Button 4 triple pressed");
      // setLight(33);
    } else if (parsed.button[3] === LONG_HOLD) {
      print("→ Button 4 long hold");
      // setLight(0);
    }
    */

  } catch (e) {
    print("onScan error:", e.message);
  }
}

// ───────────────────────────────────────
//  Initialise BLE scanner
// ───────────────────────────────────────
function init() {
  let bleConfig = Shelly.getComponentConfig("ble");
  if (!bleConfig || !bleConfig.enable) {
    print("ERROR: Bluetooth is not enabled on this device.");
    print("Go to Settings → Bluetooth and enable it, then restart the script.");
    return;
  }

  // Use active scanning for better reliability with encrypted BLU devices
  let scanParams = { duration_ms: BLE.Scanner.INFINITE_SCAN, active: true };

  if (BLE.Scanner.isRunning()) {
    // Already running (e.g. another script started it) — just subscribe
    BLE.Scanner.Subscribe(onScan);
    print("BLE scanner already running — subscribed to scan results.");
  } else {
    let started = BLE.Scanner.Start(scanParams, onScan);
    if (!started) {
      print("ERROR: Failed to start BLE scanner.");
      return;
    }
    print("BLE scanner started.");
  }

  print("Listening for BLU RC Button 4 at MAC:", BLU_MAC);
  print("Controlling Light ID:", LIGHT_ID, "on this Pro Dimmer 1PM.");
}

// Kick off
init();
