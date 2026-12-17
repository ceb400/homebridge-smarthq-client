/** @format */

import { DeviceService } from 'ge-smarthq';

/**
 * Helpers that read the door state of a refrigerator.
 *
 * Refrigerators report their doors with one of two services:
 * - V1: a mode service (domain door) whose state.mode is closed, open, open.all or open.any.
 * - V2: a door service whose state has one boolean for each door, for example
 *   topLeftOpen or bottomOpen.
 */
const REFRIGERATOR_DEVICE_TYPE = 'cloud.smarthq.device.refrigerator';
const DOOR_DOMAIN = 'cloud.smarthq.domain.door';
const DOOR_SERVICE_TYPE = 'cloud.smarthq.service.door';
const MODE_SERVICE_TYPE = 'cloud.smarthq.service.mode';

const OPEN_MODES = new Set([
	'cloud.smarthq.type.mode.open',
	'cloud.smarthq.type.mode.open.all',
	'cloud.smarthq.type.mode.open.any',
]);

function isDoorService(service: DeviceService, serviceType: string): boolean {
	return (
		service.serviceDeviceType === REFRIGERATOR_DEVICE_TYPE &&
		service.serviceType === serviceType &&
		service.domainType === DOOR_DOMAIN
	);
}

/**
 * Returns the door service of a refrigerator, or undefined if it has none.
 * The V2 door service is used if the device reports both.
 */
export function findDoorService(
	deviceServices: DeviceService[],
): DeviceService | undefined {
	return (
		deviceServices.find((service) => isDoorService(service, DOOR_SERVICE_TYPE)) ??
		deviceServices.find((service) => isDoorService(service, MODE_SERVICE_TYPE))
	);
}

/**
 * Returns true if any door is open, false if all doors are closed, or undefined if
 * the state cannot be read.
 */
export function isDoorOpen(
	serviceType: string,
	state: Record<string, unknown> | undefined,
): boolean | undefined {
	if (state == null) {
		return undefined;
	}

	if (serviceType === MODE_SERVICE_TYPE) {
		return typeof state.mode === 'string' ? OPEN_MODES.has(state.mode) : undefined;
	}

	if (serviceType === DOOR_SERVICE_TYPE) {
		const doors = Object.entries(state).filter(
			([key, value]) => key.endsWith('Open') && typeof value === 'boolean',
		);
		return doors.length > 0 ? doors.some(([, value]) => value === true) : undefined;
	}

	return undefined;
}
