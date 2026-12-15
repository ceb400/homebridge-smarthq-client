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
import {
	FRESH_FOOD_DEVICE_TYPE,
	findCurrentTemperatureService,
	findSetpointService,
	getCompartments,
	getSetpointLimits,
} from './compartments.js';
import chalk from 'chalk';

/**
 * Platform Accessory
 * An instance of this class is created for each accessory your platform registers
 * Each accessory may expose multiple services of different service types.
 */
export class Refrigerator {
	// Default temperatures for a GE Profile Refrigerator
	private refrigeratorTargetTemperature = 2.78; // Default 37F in Celsius

	private client: SmartHQClient;
	public Service: typeof Service;
	public Characteristic: typeof Characteristic;
	private api: API;
	private energyMeterValuePerHour = 0;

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

		// Check if refrigerator service is excluded from config
		if (this.platform.config.excludeFridgeServices) {
			this.platform.log.info(
				chalk.yellow(
					`Refrigerator service is excluded from config. Clearing old UUIDs for ${this.deviceId}`,
				),
			);
			// Clear old services from cache before returning
			this.clearOldServices(this.accessory);
			return;
		}

		this.setupWebSocket();

		/*
		 *  Listen for WebSocket messages for this device and update HomeKit characteristics accordingly
		 */
		this.client.on('service_update', (message: ServiceMessage) => {
			//this.client.debug(chalk.red('Wash Modes - Service Update:'+ JSON.stringify(message, null, 2)));
			if (
				message.domainType === 'cloud.smarthq.domain.energy' &&
				message.deviceType === 'cloud.smarthq.device.refrigerator'
			) {
				this.energyMeterValuePerHour +=
					(message.state?.meterValueDelta as number) || 0; // sum for the hour until reset
			}
		});

		//=====================================================================================
		setInterval(
			() => {
				this.client.debug(
					chalk.red('Watts/hour value: ' + this.energyMeterValuePerHour),
				);
				this.energyMeterValuePerHour = 0;
			},
			60 * 60 * 1000,
		);

		this.client.debug('Adding Refrigerator Thermostat');

		// set accessory information
		this.accessory
			.getService(this.Service.AccessoryInformation)!
			.setCharacteristic(this.Characteristic.Manufacturer, 'GE')
			.setCharacteristic(
				this.Characteristic.Model,
				accessory.context.device.model || 'Default-Model',
			)
			.setCharacteristic(
				this.Characteristic.SerialNumber,
				accessory.context.device.serial || 'Default-Serial',
			);

		const alerts = this.client.getDeviceAlerts(deviceId);
		if (alerts) {
			this.client.debug('Refrigerator Alerts: ' + JSON.stringify(alerts, null, 2));
		} else {
			this.client.debug('No alerts returned from getDeviceAlerts for refrigerator');
		}

		// Freezer-only column units have no fresh food compartment
		if (!getCompartments(this.deviceServices).freshFood) {
			this.client.debug('No fresh food compartment found, Refrigerator thermostat not added');
			const cachedThermostat = this.accessory.getService('Refrigerator');
			if (cachedThermostat) {
				this.accessory.removeService(cachedThermostat);
			}
			return;
		}

		//=====================================================================================
		// create a new Thermostat service for the Refrigerator
		//=====================================================================================
		const displayName = 'Refrigerator';
		const refrigeratorThermostat =
			this.accessory.getService(displayName) ||
			this.accessory.addService(
				this.Service.Thermostat,
				displayName,
				`${this.deviceId}-thermo1`,
			);
		// set the service name, this is what is displayed as the default name on the Home app
		refrigeratorThermostat.setCharacteristic(this.Characteristic.Name, displayName);
		refrigeratorThermostat.addOptionalCharacteristic(
			this.Characteristic.ConfiguredName,
		);
		refrigeratorThermostat.setCharacteristic(
			this.Characteristic.ConfiguredName,
			displayName,
		);

		const currentHeatCoolCharacteristic = refrigeratorThermostat.getCharacteristic(
			this.Characteristic.CurrentHeatingCoolingState,
		);
		const targetHeatCoolCharacteristic = refrigeratorThermostat.getCharacteristic(
			this.Characteristic.TargetHeatingCoolingState,
		);
		const currentTempCharacteristic = refrigeratorThermostat.getCharacteristic(
			this.Characteristic.CurrentTemperature,
		);
		const targetTempCharacteristic = refrigeratorThermostat.getCharacteristic(
			this.Characteristic.TargetTemperature,
		);

		// Now modify the properties for each characteristic to match the refrigerator capabilities
		// Only allow COOL mode for refrigerator
		currentHeatCoolCharacteristic.setProps({
			minValue: this.Characteristic.CurrentHeatingCoolingState.OFF,
			maxValue: this.Characteristic.CurrentHeatingCoolingState.COOL,
			validValues: [this.Characteristic.CurrentHeatingCoolingState.COOL],
		});

		// Only allow COOL mode for refrigerator
		targetHeatCoolCharacteristic.setProps({
			minValue: this.Characteristic.TargetHeatingCoolingState.OFF,
			maxValue: this.Characteristic.TargetHeatingCoolingState.COOL,
			validValues: [this.Characteristic.TargetHeatingCoolingState.COOL],
		});

		try {
			currentTempCharacteristic.setProps({
				minValue: 0,
				maxValue: 8.0,
				minStep: 0.1,
			});
		} catch (error) {
			this.client.debug(
				'Error setting Refrigerator Current Temperature properties: ' + error,
			);
		}

		// Change properties for the characteristic for a GE Profile Refrigerator temperature range is 1.111C (34F) to 5.556C (42F)
		// Values obtained from SmartHQ Api service config for refrigerator.freshfood.temperature   see HB log output when debug is enabled
		// The range in the service config is used instead when the device reports one
		const limits = getSetpointLimits(
			findSetpointService(this.deviceServices, FRESH_FOOD_DEVICE_TYPE),
		);
		try {
			targetTempCharacteristic.setProps({
				minValue: limits?.minValue ?? 1.111,
				maxValue: limits?.maxValue ?? 5.556,
				minStep: 0.1,
			});
		} catch (error) {
			this.client.debug(
				'Error setting Refrigerator Target Temperature properties: ' + error,
			);
		}

		// create handlers for required characteristics
		refrigeratorThermostat
			.getCharacteristic(this.Characteristic.CurrentHeatingCoolingState)
			.onGet(this.getCurrentHeatingCoolingState.bind(this));
		// Only allow COOL mode for refrigerator
		refrigeratorThermostat
			.getCharacteristic(this.Characteristic.TargetHeatingCoolingState)
			.onGet(this.setTargetHeatingCoolingState.bind(this))
			.onSet(this.setTargetHeatingCoolingState.bind(this));

		refrigeratorThermostat
			.getCharacteristic(this.Characteristic.CurrentTemperature)
			.onGet(this.getFridgeTemperature.bind(this));

		refrigeratorThermostat
			.getCharacteristic(this.Characteristic.TargetTemperature)
			.onGet(this.getFridgeTargetTemperature.bind(this))
			.onSet(this.setFridgeTemperature.bind(this));

		refrigeratorThermostat
			.getCharacteristic(this.Characteristic.TemperatureDisplayUnits)
			.onGet(this.handleTemperatureDisplayUnitsGet.bind(this))
			.onSet(this.handleTemperatureDisplayUnitsSet.bind(this));

		//=====================================================================================
		// Updating characteristics values asynchronously.
		//=====================================================================================

		setInterval(() => {
			// push the new value to HomeKit
			this.getFridgeTemperature().then((temp) => {
				refrigeratorThermostat
					.getCharacteristic(this.Characteristic.CurrentTemperature)
					.updateValue(temp);
			});
		}, 30000);
	}

	//=====================================================================================
	// Refrigerator Temperature Handlers using SmartHQ API commands in smartHqApi.ts
	//=====================================================================================
	async getFridgeTemperature(): Promise<number> {
		return this.getServiceTemperature(
			findCurrentTemperatureService(this.deviceServices, FRESH_FOOD_DEVICE_TYPE),
		);
	}

	//=====================================================================================
	async getFridgeTargetTemperature(): Promise<number> {
		return this.getServiceTemperature(
			findSetpointService(this.deviceServices, FRESH_FOOD_DEVICE_TYPE),
		);
	}

	//=====================================================================================
	async getServiceTemperature(service: DeviceService | undefined): Promise<number> {
		if (!service) {
			return 2.78; // Return 2.78C (37F) if no service
		}
		try {
			const response = await this.client.getServiceDetails(
				this.deviceId,
				service.serviceId,
			);
			if (response?.state?.celsiusConverted == null) {
				this.client.debug(
					'No state.celsiusConverted returned from getFridgeTemperature state',
				);
				return 2.78; // Return 2.78C (37F) if no data
			}
			return Number(response.state.celsiusConverted);
		} catch (error) {
			this.client.debug('Error getting Refrigerator Temperature: ' + error);
			return 2.78; // Return 2.78C (37F) on error
		}
	}

	//=====================================================================================
	async setFridgeTemperature(value: CharacteristicValue) {
		this.refrigeratorTargetTemperature = value as number;

		const cmdBody = {
			command: {
				commandType: 'cloud.smarthq.command.temperature.set',
				celsius: value as number,
			},
			kind: 'service#command',
			deviceId: this.deviceId,
			serviceDeviceType: 'cloud.smarthq.device.refrigerator.freshfood',
			serviceType: 'cloud.smarthq.service.temperature',
			domainType: 'cloud.smarthq.domain.setpoint',
		};

		try {
			const response = await this.client.sendCommand(cmdBody);

			if (response == null) {
				this.client.debug('No response from setFridgeTemperature command');
				return;
			}
		} catch (error) {
			this.client.debug('Error sending setFridgeTemperature command: ' + error);
			return;
		}
	}

	//=====================================================================================
	getCurrentHeatingCoolingState() {
		// set this to a valid value for CurrentHeatingCoolingState
		const currentValue = this.Characteristic.CurrentHeatingCoolingState.COOL;

		return currentValue;
	}
	/**
	 * Handle requests to get the current value of the "Target Heating Cooling State" characteristic
	 */
	//=====================================================================================
	setCurrentHeatingCoolingState() {
		// set this to a valid value for TargetHeatingCoolingState
		const currentValue = this.Characteristic.TargetHeatingCoolingState.COOL;

		return currentValue;
	}
	/**
	 * Handle requests to set the "Target Heating Cooling State" characteristic
	 */
	//=====================================================================================
	setTargetHeatingCoolingState() {
		// Nothing to do since refrigerator can only be in COOL mode
		const currentValue = this.Characteristic.TargetHeatingCoolingState.COOL;

		return currentValue;
	}

	/**
	 * Handle requests to get the current value of the "Target Temperature" characteristic
	 */
	//=====================================================================================
	getTargetTemperatureGet() {
		const currentValue = this.refrigeratorTargetTemperature;

		return currentValue;
	}

	/**
	 * Handle requests to get the current value of the "Temperature Display Units" characteristic
	 */
	//=====================================================================================
	handleTemperatureDisplayUnitsGet() {
		// set this to a valid value for TemperatureDisplayUnits
		const currentValue = this.Characteristic.TemperatureDisplayUnits.CELSIUS;

		return currentValue;
	}

	/**
	 * Handle requests to set the "Temperature Display Units" characteristic
	 */
	//=====================================================================================
	handleTemperatureDisplayUnitsSet(value: CharacteristicValue) {
		if (value === this.Characteristic.TemperatureDisplayUnits.FAHRENHEIT) {
			this.client.debug('Temperature Display Units set to FAHRENHEIT');
		}
	}

	async setupWebSocket() {
		try {
			await this.client.connect();
		} catch (error) {
			this.platform.log.warn(
				'Failed to connect to SmartHQ WebSocket during platform initialization: ' +
					error,
			);
		}
	}

	/**
	 * Remove all old services from cache (except AccessoryInformation)
	 * This clears old UUIDs and prevents service conflicts when recreating services
	 */
	clearOldServices(accessory: PlatformAccessory) {
		const servicesToRemove: Service[] = [];

		// Collect all services except AccessoryInformation
		for (const service of accessory.services) {
			if (service.UUID !== this.Service.AccessoryInformation.UUID) {
				servicesToRemove.push(service);
			}
		}

		// Remove the collected services
		servicesToRemove.forEach((service) => {
			this.client.debug(
				chalk.yellow(`Removing cached service: ${service.displayName}`),
			);
			accessory.removeService(service);
		});
	}
}
