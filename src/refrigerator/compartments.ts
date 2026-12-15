/** @format */

import { DeviceService } from 'ge-smarthq';

/**
 * Helpers that find the temperature services of each refrigerator compartment.
 *
 * Most refrigerators have a fresh food and a freezer compartment, but column units
 * (for example the Monogram ZIR241 all-refrigerator and ZIF241 all-freezer) report
 * only one of them. A model may also report an actual temperature service
 * (domain actual.temperature) in addition to the setpoint service.
 */
export const FRESH_FOOD_DEVICE_TYPE = 'cloud.smarthq.device.refrigerator.freshfood';
export const FREEZER_DEVICE_TYPE = 'cloud.smarthq.device.refrigerator.freezer';

const TEMPERATURE_SERVICE_TYPE = 'cloud.smarthq.service.temperature';
const SETPOINT_DOMAIN = 'cloud.smarthq.domain.setpoint';
const ACTUAL_TEMPERATURE_DOMAIN = 'cloud.smarthq.domain.actual.temperature';

export interface Compartments {
	freshFood: boolean;
	freezer: boolean;
}

export interface TemperatureLimits {
	minValue: number;
	maxValue: number;
}

function findTemperatureService(
	deviceServices: DeviceService[],
	serviceDeviceType: string,
	domainType?: string,
): DeviceService | undefined {
	return deviceServices.find(
		(service) =>
			service.serviceDeviceType === serviceDeviceType &&
			service.serviceType === TEMPERATURE_SERVICE_TYPE &&
			(domainType === undefined || service.domainType === domainType),
	);
}

/**
 * Returns the compartments that have a temperature service.
 * If neither is found, both are returned so that the thermostats of models that
 * report their services differently are not removed.
 */
export function getCompartments(deviceServices: DeviceService[]): Compartments {
	const freshFood = !!findTemperatureService(deviceServices, FRESH_FOOD_DEVICE_TYPE);
	const freezer = !!findTemperatureService(deviceServices, FREEZER_DEVICE_TYPE);

	if (!freshFood && !freezer) {
		return { freshFood: true, freezer: true };
	}
	return { freshFood, freezer };
}

/**
 * Returns the setpoint service of a compartment, or any temperature service of the
 * compartment if no service has the setpoint domain.
 */
export function findSetpointService(
	deviceServices: DeviceService[],
	serviceDeviceType: string,
): DeviceService | undefined {
	return (
		findTemperatureService(deviceServices, serviceDeviceType, SETPOINT_DOMAIN) ??
		findTemperatureService(deviceServices, serviceDeviceType)
	);
}

/**
 * Returns the actual temperature service of a compartment.
 * Models without one (such as the column units) fall back to the setpoint service.
 */
export function findCurrentTemperatureService(
	deviceServices: DeviceService[],
	serviceDeviceType: string,
): DeviceService | undefined {
	return (
		findTemperatureService(
			deviceServices,
			serviceDeviceType,
			ACTUAL_TEMPERATURE_DOMAIN,
		) ?? findSetpointService(deviceServices, serviceDeviceType)
	);
}

/**
 * Returns the setpoint range in Celsius from the service config, or undefined if
 * the config does not give a valid range.
 */
export function getSetpointLimits(
	service: DeviceService | undefined,
): TemperatureLimits | undefined {
	const minValue = service?.config?.celsiusMinimumConverted;
	const maxValue = service?.config?.celsiusMaximumConverted;

	if (
		typeof minValue !== 'number' ||
		typeof maxValue !== 'number' ||
		!Number.isFinite(minValue) ||
		!Number.isFinite(maxValue) ||
		minValue >= maxValue
	) {
		return undefined;
	}
	return { minValue, maxValue };
}
