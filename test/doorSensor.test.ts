import { EventEmitter } from "node:events";
import { jest } from "@jest/globals";
import * as hap from "@homebridge/hap-nodejs";
import { DeviceService } from "ge-smarthq";

// Real HAP-NodeJS services (installed with homebridge) are used so that service lookup
// and removal by subtype behave as in Homebridge. Accessories are never published.
// The SmartHQ client is replaced so that no request leaves the test.
const serviceStates = new Map<string, Record<string, unknown>>();
const clients: FakeClient[] = [];

class FakeClient extends EventEmitter {
  connect = jest.fn(async () => undefined);
  debug = jest.fn();
  getDeviceAlerts = jest.fn(() => undefined);
  sendCommand = jest.fn(async () => ({}));
  getServiceDetails = jest.fn(async (_deviceId: string, serviceId: string) => ({
    serviceId,
    state: serviceStates.get(serviceId),
  }));

  constructor() {
    super();
    clients.push(this);
  }
}

jest.unstable_mockModule("ge-smarthq", () => ({ SmartHQClient: FakeClient }));

const { setupRefrigeratorServices } = await import("../src/refrigeratorServices.js");
const { DoorSensor } = await import("../src/refrigerator/doorSensor.js");

const DEVICE_ID = "device-1";
const DOOR_SUBTYPE = `${DEVICE_ID}-door1`;
const { ContactSensorState } = hap.Characteristic;

function service(
  serviceId: string,
  serviceDeviceType: string,
  serviceType: string,
  domainType: string,
  state?: Record<string, unknown>,
): DeviceService {
  return { serviceId, serviceDeviceType, serviceType, domainType, supportedCommands: [], state };
}

const freshFoodSetpoint = service(
  "ff-setpoint",
  "cloud.smarthq.device.refrigerator.freshfood",
  "cloud.smarthq.service.temperature",
  "cloud.smarthq.domain.setpoint",
);
const freezerSetpoint = service(
  "fz-setpoint",
  "cloud.smarthq.device.refrigerator.freezer",
  "cloud.smarthq.service.temperature",
  "cloud.smarthq.domain.setpoint",
);
const doorClosed = { mode: "cloud.smarthq.type.mode.closed" };
const doorOpen = { mode: "cloud.smarthq.type.mode.open.any" };
const door = service(
  "door",
  "cloud.smarthq.device.refrigerator",
  "cloud.smarthq.service.mode",
  "cloud.smarthq.domain.door",
  doorClosed,
);

const withDoor = [freshFoodSetpoint, freezerSetpoint, door];
const withoutDoor = [freshFoodSetpoint, freezerSetpoint];

function makePlatform(config: Record<string, unknown>) {
  return {
    api: { hap },
    config,
    log: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
    debug: jest.fn(),
  };
}

function makeAccessory() {
  const accessory = new hap.Accessory("Refrigerator", hap.uuid.generate(DEVICE_ID));
  (accessory as unknown as { context: unknown }).context = {
    device: { model: "TEST", serial: "TEST" },
  };
  return accessory;
}

function setup(config: Record<string, unknown>) {
  return { platform: makePlatform(config), accessory: makeAccessory() };
}

function run(
  platform: ReturnType<typeof makePlatform>,
  accessory: hap.Accessory,
  deviceServices: DeviceService[],
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setupRefrigeratorServices.call(platform as any, accessory as any, deviceServices, DEVICE_ID);
}

function doorSensor(accessory: hap.Accessory) {
  return accessory.getServiceById(hap.Service.ContactSensor, DOOR_SUBTYPE);
}

function serviceSummary(accessory: hap.Accessory) {
  return accessory.services.map((s) => `${s.UUID}/${s.subtype ?? ""}`).sort();
}

beforeEach(() => {
  jest.useFakeTimers();
  clients.length = 0;
  serviceStates.clear();
  serviceStates.set("door", doorClosed);
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("door sensor not enabled", () => {
  it("adds no contact sensor and gives the same services as an appliance without a door service", () => {
    const a = setup({});
    run(a.platform, a.accessory, withDoor);
    const b = setup({});
    run(b.platform, b.accessory, withoutDoor);

    expect(doorSensor(a.accessory)).toBeUndefined();
    expect(a.accessory.getService(hap.Service.ContactSensor)).toBeUndefined();
    expect(serviceSummary(a.accessory)).toEqual(serviceSummary(b.accessory));
  });

  it("does not read the door service", () => {
    const { platform, accessory } = setup({});
    run(platform, accessory, withDoor);
    jest.advanceTimersByTime(60000);

    for (const client of clients) {
      expect(client.getServiceDetails).not.toHaveBeenCalledWith(DEVICE_ID, "door");
    }
  });

  it("removes a door sensor left in the cache", () => {
    const { platform, accessory } = setup({});
    accessory.addService(hap.Service.ContactSensor, "Door", DOOR_SUBTYPE);
    run(platform, accessory, withDoor);

    expect(doorSensor(accessory)).toBeUndefined();
  });

  it("keeps other contact sensors", () => {
    const { platform, accessory } = setup({});
    accessory.addService(hap.Service.ContactSensor, "Other", "other-sensor");
    run(platform, accessory, withDoor);

    expect(accessory.getServiceById(hap.Service.ContactSensor, "other-sensor")).toBeDefined();
  });
});

describe("door sensor enabled", () => {
  it("adds no contact sensor when the appliance has no door service", () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    run(platform, accessory, withoutDoor);
    jest.advanceTimersByTime(60000);

    expect(doorSensor(accessory)).toBeUndefined();
    for (const client of clients) {
      expect(client.getServiceDetails).not.toHaveBeenCalledWith(DEVICE_ID, "door");
    }
  });

  it("adds no contact sensor when refrigerator services are excluded", () => {
    const { platform, accessory } = setup({ addDoorSensor: true, excludeFridgeServices: true });
    run(platform, accessory, withDoor);

    expect(doorSensor(accessory)).toBeUndefined();
  });

  it("adds one contact sensor with the initial door state", () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    run(platform, accessory, withDoor);

    const sensor = doorSensor(accessory);
    expect(sensor).toBeDefined();
    expect(accessory.services.filter((s) => s.UUID === hap.Service.ContactSensor.UUID)).toHaveLength(1);
    expect(sensor!.getCharacteristic(ContactSensorState).value).toBe(
      ContactSensorState.CONTACT_DETECTED,
    );
  });

  it("reuses the cached contact sensor", () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    const cached = accessory.addService(hap.Service.ContactSensor, "Door", DOOR_SUBTYPE);
    run(platform, accessory, withDoor);

    expect(doorSensor(accessory)).toBe(cached);
  });

  it("updates from WebSocket messages for its own door service only", () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    run(platform, accessory, withDoor);
    const state = doorSensor(accessory)!.getCharacteristic(ContactSensorState);

    const emit = (message: Record<string, unknown>) =>
      clients.forEach((client) => client.emit("service_update", message));

    emit({ deviceId: "device-2", serviceId: "door", state: doorOpen });
    expect(state.value).toBe(ContactSensorState.CONTACT_DETECTED);

    emit({ deviceId: DEVICE_ID, serviceId: "ff-setpoint", state: doorOpen });
    expect(state.value).toBe(ContactSensorState.CONTACT_DETECTED);

    emit({ deviceId: DEVICE_ID, serviceId: "door", state: doorOpen });
    expect(state.value).toBe(ContactSensorState.CONTACT_NOT_DETECTED);

    emit({ deviceId: DEVICE_ID, serviceId: "door", state: {} });
    expect(state.value).toBe(ContactSensorState.CONTACT_NOT_DETECTED);

    emit({ deviceId: DEVICE_ID, serviceId: "door", state: doorClosed });
    expect(state.value).toBe(ContactSensorState.CONTACT_DETECTED);
  });

  it("updates from polling", async () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    run(platform, accessory, withDoor);
    const state = doorSensor(accessory)!.getCharacteristic(ContactSensorState);

    serviceStates.set("door", doorOpen);
    await jest.advanceTimersByTimeAsync(30000);
    expect(state.value).toBe(ContactSensorState.CONTACT_NOT_DETECTED);

    serviceStates.set("door", doorClosed);
    await jest.advanceTimersByTimeAsync(30000);
    expect(state.value).toBe(ContactSensorState.CONTACT_DETECTED);
  });

  it("keeps the last state when polling fails", async () => {
    const { platform, accessory } = setup({ addDoorSensor: true });
    run(platform, accessory, withDoor);
    const state = doorSensor(accessory)!.getCharacteristic(ContactSensorState);
    clients.forEach((client) =>
      client.getServiceDetails.mockRejectedValue(new Error("network")),
    );

    await jest.advanceTimersByTimeAsync(30000);
    expect(state.value).toBe(ContactSensorState.CONTACT_DETECTED);
  });
});

describe("DoorSensor.removeCachedService", () => {
  it("does nothing when there is no cached door sensor", () => {
    const { platform, accessory } = setup({});
    const before = serviceSummary(accessory);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    DoorSensor.removeCachedService(platform as any, accessory as any, DEVICE_ID);

    expect(serviceSummary(accessory)).toEqual(before);
  });
});
