import { DeviceService } from "ge-smarthq";
import {
  FREEZER_DEVICE_TYPE,
  FRESH_FOOD_DEVICE_TYPE,
  findCurrentTemperatureService,
  findSetpointService,
  getCompartments,
  getSetpointLimits,
} from "../src/refrigerator/compartments.js";

function service(
  serviceId: string,
  serviceDeviceType: string,
  serviceType: string,
  domainType: string,
  config?: Record<string, unknown>,
): DeviceService {
  return {
    serviceId,
    serviceDeviceType,
    serviceType,
    domainType,
    supportedCommands: [],
    config,
  };
}

const TEMPERATURE = "cloud.smarthq.service.temperature";
const TOGGLE = "cloud.smarthq.service.toggle";
const SETPOINT = "cloud.smarthq.domain.setpoint";
const ACTUAL = "cloud.smarthq.domain.actual.temperature";

const freshFoodSetpoint = service("ff-setpoint", FRESH_FOOD_DEVICE_TYPE, TEMPERATURE, SETPOINT, {
  fahrenheitMinimum: 34,
  fahrenheitMaximum: 42,
  celsiusMinimumConverted: 1.1111111111111112,
  celsiusMaximumConverted: 5.555555555555555,
});
const freezerSetpoint = service("fz-setpoint", FREEZER_DEVICE_TYPE, TEMPERATURE, SETPOINT, {
  fahrenheitMinimum: -6,
  fahrenheitMaximum: 4,
  celsiusMinimumConverted: -21.11111111111111,
  celsiusMaximumConverted: -15.555555555555555,
});
// Convertible drawer temperatures must not count as a fresh food compartment
const drawerSetpoint = service(
  "drawer-setpoint",
  "cloud.smarthq.device.refrigerator.convertibledrawer.mode1",
  TEMPERATURE,
  SETPOINT,
);
const doorStatus = service("door", "cloud.smarthq.device.refrigerator", "cloud.smarthq.service.mode", "cloud.smarthq.domain.door");

// Service lists as reported for Monogram column units
const allRefrigerator = [
  doorStatus,
  drawerSetpoint,
  freshFoodSetpoint,
  service("ff-turbo", FRESH_FOOD_DEVICE_TYPE, TOGGLE, "cloud.smarthq.domain.turbo"),
];
const allFreezer = [
  doorStatus,
  drawerSetpoint,
  service("fz-turbo", FREEZER_DEVICE_TYPE, TOGGLE, "cloud.smarthq.domain.turbo"),
  freezerSetpoint,
];
const combined = [doorStatus, freshFoodSetpoint, freezerSetpoint];

describe("getCompartments", () => {
  it("finds both compartments on a combined refrigerator", () => {
    expect(getCompartments(combined)).toEqual({ freshFood: true, freezer: true });
  });

  it("finds only the fresh food compartment on an all-refrigerator column", () => {
    expect(getCompartments(allRefrigerator)).toEqual({ freshFood: true, freezer: false });
  });

  it("finds only the freezer compartment on an all-freezer column", () => {
    expect(getCompartments(allFreezer)).toEqual({ freshFood: false, freezer: true });
  });

  it("keeps both compartments when no temperature service is reported", () => {
    expect(getCompartments([doorStatus, drawerSetpoint])).toEqual({ freshFood: true, freezer: true });
    expect(getCompartments([])).toEqual({ freshFood: true, freezer: true });
  });
});

describe("temperature service lookup", () => {
  const freshFoodActual = service("ff-actual", FRESH_FOOD_DEVICE_TYPE, TEMPERATURE, ACTUAL);
  // Actual temperature listed first, as the order of services is not fixed
  const v2 = [freshFoodActual, freshFoodSetpoint, freezerSetpoint];

  it("reads the target from the setpoint service", () => {
    expect(findSetpointService(v2, FRESH_FOOD_DEVICE_TYPE)).toBe(freshFoodSetpoint);
  });

  it("reads the current temperature from the actual temperature service", () => {
    expect(findCurrentTemperatureService(v2, FRESH_FOOD_DEVICE_TYPE)).toBe(freshFoodActual);
  });

  it("uses the setpoint as current temperature when there is no actual temperature", () => {
    expect(findCurrentTemperatureService(v2, FREEZER_DEVICE_TYPE)).toBe(freezerSetpoint);
  });

  it("uses any temperature service of the compartment when no domain matches", () => {
    const other = service("ff-other", FRESH_FOOD_DEVICE_TYPE, TEMPERATURE, "cloud.smarthq.domain.other");
    expect(findSetpointService([other], FRESH_FOOD_DEVICE_TYPE)).toBe(other);
    expect(findCurrentTemperatureService([other], FRESH_FOOD_DEVICE_TYPE)).toBe(other);
  });

  it("returns undefined for a missing compartment", () => {
    expect(findSetpointService(allRefrigerator, FREEZER_DEVICE_TYPE)).toBeUndefined();
    expect(findCurrentTemperatureService(allFreezer, FRESH_FOOD_DEVICE_TYPE)).toBeUndefined();
  });
});

describe("getSetpointLimits", () => {
  it("reads the Celsius range from the service config", () => {
    expect(getSetpointLimits(freezerSetpoint)).toEqual({
      minValue: -21.11111111111111,
      maxValue: -15.555555555555555,
    });
  });

  it("returns undefined when the config has no valid range", () => {
    expect(getSetpointLimits(undefined)).toBeUndefined();
    expect(getSetpointLimits(drawerSetpoint)).toBeUndefined();
    expect(
      getSetpointLimits(
        service("bad", FREEZER_DEVICE_TYPE, TEMPERATURE, SETPOINT, {
          celsiusMinimumConverted: "-21",
          celsiusMaximumConverted: -15,
        }),
      ),
    ).toBeUndefined();
    expect(
      getSetpointLimits(
        service("reversed", FREEZER_DEVICE_TYPE, TEMPERATURE, SETPOINT, {
          celsiusMinimumConverted: -15,
          celsiusMaximumConverted: -21,
        }),
      ),
    ).toBeUndefined();
  });
});
