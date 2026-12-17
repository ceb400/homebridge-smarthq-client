/** @format */

import {
	API,
	CharacteristicValue,
	PlatformAccessory,
	Service,
	Characteristic,
} from 'homebridge';
import { SmartHQClient, DeviceService } from 'ge-smarthq';
import { SmartHqPlatform } from '../platform.js';
import { ServiceMessage } from '../index.js';
import { findDoorService, isDoorOpen } from './doors.js';

/**
 * Contact sensor that shows if any door of the refrigerator is open.
 * The state is updated from SmartHQ WebSocket messages, and polled in case a message
 * is missed.
 */
export class DoorSensor {
	private client: SmartHQClient;
	public readonly Service: typeof Service;
	public readonly Characteristic: typeof Characteristic;
	private readonly api: API;
	private doorOpen = false;

	constructor(
		private readonly platform: SmartHqPlatform,
		private readonly accessory: PlatformAccessory,
		public readonly deviceServices: DeviceService[],
		public readonly deviceId: string,
	) {
		this.api = platform.api;
		this.Service = this.api.hap.Service;
		this.Characteristic = this.api.hap.Characteristic;
		this.accessory = accessory;
		this.deviceServices = deviceServices;
		this.deviceId = deviceId;
		this.client = new SmartHQClient({
			clientId: platform.config.clientId,
			clientSecret: platform.config.clientSecret,
			redirectUri: platform.config.redirectUri,
			debug: platform.config.debug || false,
		});

		const doorService = findDoorService(this.deviceServices);
		if (!doorService) {
			this.client.debug('No door service found, Door sensor not added');
			DoorSensor.removeCachedService(platform, accessory, deviceId);
			return;
		}

		this.client.debug('Adding Door Contact Sensor');

		//=====================================================================================
		// create a Door contact sensor for the Refrigerator
		//=====================================================================================
		const displayName = 'Door';

		const doorSensor =
			this.accessory.getServiceById(
				this.Service.ContactSensor,
				`${this.deviceId}-door1`,
			) ||
			this.accessory.addService(
				this.Service.ContactSensor,
				displayName,
				`${this.deviceId}-door1`,
			);
		doorSensor.setCharacteristic(this.Characteristic.Name, displayName);

		doorSensor.addOptionalCharacteristic(this.Characteristic.ConfiguredName);
		doorSensor.setCharacteristic(this.Characteristic.ConfiguredName, displayName);

		this.doorOpen = isDoorOpen(doorService.serviceType, doorService.state) ?? false;

		doorSensor
			.getCharacteristic(this.Characteristic.ContactSensorState)
			.onGet(this.getContactSensorState.bind(this))
			.updateValue(this.getContactSensorState());

		this.client.on('service_update', (message: ServiceMessage) => {
			if (
				message.deviceId !== this.deviceId ||
				message.serviceId !== doorService.serviceId
			) {
				return;
			}
			this.updateDoorState(
				doorSensor,
				isDoorOpen(doorService.serviceType, message.state),
			);
		});

		this.setupWebSocket();

		setInterval(async () => {
			try {
				const response = await this.client.getServiceDetails(
					this.deviceId,
					doorService.serviceId,
				);
				this.updateDoorState(
					doorSensor,
					isDoorOpen(doorService.serviceType, response?.state),
				);
			} catch (error) {
				this.client.debug('Error getting Door state: ' + error);
			}
		}, 30000);
	}

	/**
	 * Remove a Door sensor left in the cache, for example after addDoorSensor is turned off.
	 */
	static removeCachedService(
		platform: SmartHqPlatform,
		accessory: PlatformAccessory,
		deviceId: string,
	) {
		const cachedSensor = accessory.getServiceById(
			platform.api.hap.Service.ContactSensor,
			`${deviceId}-door1`,
		);
		if (cachedSensor) {
			accessory.removeService(cachedSensor);
		}
	}

	//=====================================================================================
	getContactSensorState(): CharacteristicValue {
		return this.doorOpen
			? this.Characteristic.ContactSensorState.CONTACT_NOT_DETECTED
			: this.Characteristic.ContactSensorState.CONTACT_DETECTED;
	}

	//=====================================================================================
	updateDoorState(doorSensor: Service, doorOpen: boolean | undefined) {
		if (doorOpen === undefined || doorOpen === this.doorOpen) {
			return;
		}
		this.doorOpen = doorOpen;
		this.client.debug(`Door ${doorOpen ? 'opened' : 'closed'} for ${this.deviceId}`);
		doorSensor.updateCharacteristic(
			this.Characteristic.ContactSensorState,
			this.getContactSensorState(),
		);
	}

	async setupWebSocket() {
		try {
			await this.client.connect();
		} catch (error) {
			this.platform.log.warn(
				'Failed to connect to SmartHQ WebSocket for Door sensor: ' + error,
			);
		}
	}
}
