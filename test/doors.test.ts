import { DeviceService } from "ge-smarthq";
import { findDoorService, isDoorOpen } from "../src/refrigerator/doors.js";

const REFRIGERATOR = "cloud.smarthq.device.refrigerator";
const MODE = "cloud.smarthq.service.mode";
const DOOR = "cloud.smarthq.service.door";
const DOOR_DOMAIN = "cloud.smarthq.domain.door";

function service(
  serviceId: string,
  serviceDeviceType: string,
  serviceType: string,
  domainType: string,
  state?: Record<string, unknown>,
): DeviceService {
  return { serviceId, serviceDeviceType, serviceType, domainType, supportedCommands: [], state };
}

// V1 door service as reported by Monogram column units
const modeDoor = service("mode-door", REFRIGERATOR, MODE, DOOR_DOMAIN, {
  mode: "cloud.smarthq.type.mode.closed",
});
const v2Door = service("v2-door", REFRIGERATOR, DOOR, DOOR_DOMAIN, {
  topLeftOpen: false,
  topRightOpen: false,
});
const temperatureUnits = service(
  "units",
  REFRIGERATOR,
  MODE,
  "cloud.smarthq.domain.temperatureunits",
  { mode: "cloud.smarthq.type.mode.fahrenheit" },
);
const drawerMode = service(
  "drawer",
  "cloud.smarthq.device.refrigerator.convertibledrawer",
  MODE,
  "cloud.smarthq.domain.mode.selection",
);

describe("findDoorService", () => {
  it("finds the V1 door mode service", () => {
    expect(findDoorService([temperatureUnits, modeDoor, drawerMode])).toBe(modeDoor);
  });

  it("finds the V2 door service", () => {
    expect(findDoorService([temperatureUnits, v2Door])).toBe(v2Door);
  });

  it("uses the V2 door service when both are reported", () => {
    expect(findDoorService([modeDoor, v2Door])).toBe(v2Door);
  });

  it("returns undefined when there is no door service", () => {
    expect(findDoorService([])).toBeUndefined();
    expect(findDoorService([temperatureUnits, drawerMode])).toBeUndefined();
  });

  it("does not use door services of other components", () => {
    const otherDoor = service("other", "cloud.smarthq.device.refrigerator.freezer", MODE, DOOR_DOMAIN);
    expect(findDoorService([otherDoor])).toBeUndefined();
  });
});

describe("isDoorOpen", () => {
  it("reads the V1 door mode", () => {
    expect(isDoorOpen(MODE, { mode: "cloud.smarthq.type.mode.closed" })).toBe(false);
    expect(isDoorOpen(MODE, { mode: "cloud.smarthq.type.mode.open" })).toBe(true);
    expect(isDoorOpen(MODE, { mode: "cloud.smarthq.type.mode.open.all" })).toBe(true);
    expect(isDoorOpen(MODE, { mode: "cloud.smarthq.type.mode.open.any" })).toBe(true);
  });

  it("treats other V1 modes as closed", () => {
    expect(isDoorOpen(MODE, { mode: "cloud.smarthq.type.mode.other" })).toBe(false);
  });

  it("reads the V2 door booleans", () => {
    expect(isDoorOpen(DOOR, { topLeftOpen: false, topRightOpen: false })).toBe(false);
    expect(isDoorOpen(DOOR, { topLeftOpen: false, bottomOpen: true })).toBe(true);
    expect(isDoorOpen(DOOR, { topRightDoorInDoorOpen: true })).toBe(true);
  });

  it("ignores V2 fields that are not doors", () => {
    expect(isDoorOpen(DOOR, { disabled: true, singleOpen: false })).toBe(false);
    expect(isDoorOpen(DOOR, { disabled: true })).toBeUndefined();
  });

  it("returns undefined when the state cannot be read", () => {
    expect(isDoorOpen(MODE, undefined)).toBeUndefined();
    expect(isDoorOpen(MODE, {})).toBeUndefined();
    expect(isDoorOpen(MODE, { mode: 1 })).toBeUndefined();
    expect(isDoorOpen(DOOR, {})).toBeUndefined();
    expect(isDoorOpen(DOOR, { topOpen: "true" })).toBeUndefined();
    expect(isDoorOpen("cloud.smarthq.service.toggle", { on: true })).toBeUndefined();
  });
});
