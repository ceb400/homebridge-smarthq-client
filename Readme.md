<!-- @format -->

<img src="images/homebridge.svg" width="100" height="100">

# Homebridge-SmartHQ Client

A homebridge plugin for GE appliances using the SmartHQ API s (Identity and Access Management API, Digital Twin API) from npm pkg 'ge-smarthq'. The following devices are implemented:

- refrigerator
- dishwasher
- air conditioner
- dehumidifier
- Other devices will be discovered and service information could be written to the log to assist in adding support for more devices.

The refrigerator services include controls for:

- refrigerator temperature
- freezer temperature
- controls lock
- convertible drawer modes
- dispenser light
- door contact sensor (open when any door is open)
- icemaker
- interior light
- sabbath mode
- temperature units
- turbo cool modes refrigerator & freezer
- water filter maintenance (see notes)
- additional switches are used to implement notifications

The dishwasher services include controls for:

- Wash cycle presets
- Wash temperatures
- Dry temperatures
- Wash zones
- Options for steam, bottlewash, silverware, sabbath mode, controls lock

The air conditioner services include controls for:

- AC temperature
- AC fan speed
- AC modes (Cool, ECO, Dry, Fan Only)

The dehumidifier services include controls for:

- Target humidity
- Current humidity
- Fan speed
- Filter Maintenance
- Leak Sensor
- Continuous mode switch

## Installation

Option 1: Homebridge UI

Go to the 'Plugins' page, search for homebridge-smarthq-client, and click 'Install'.

Option 2: Manually

Run the following command to install the plugin globally:

```
$ sudo npm install homebridge-smarthq-client -g
```

## Requirements

The SmartHQ API uses an OAuth 2.0 authentication process. The steps required to setup an account in order to use the API are

- Follow the steps at [Get Started - SmartHQ Docs](https://docs.smarthq.com/get-started/)  
  (The Callback URL specified in step 2.4 must match the corresponding field in the plugin config setup (recommended http://localhost:8888/callback)

      OR

    The alternative for Raspberry pi OS users with no desktop/browser is to the follow the Step 3 in [Get Started - SmartHQ Docs](https://docs.smarthq.com/get-started/) to obtain the tokens via Postman and copy the tokens to the file where they are stored. See Initial Authentication section for file name and format.

- When step 2 from Get Started is complete and you have created an app, click on the app to display your apps page. Find the Credentials tab and copy the **Client Id**, **Client Secret** and **Callback URL** to the plugin config.

## Configuration

Use the Homebridge UI to configure this plugin. See **Requirements** for steps to obtain a Client Id and Client Secret.

- Select the device types you want to exclude/prevent from creating Homekit services.

- Select the services you want to add for the appliance (dishwasher, refrigerator) in the plugin config.

- Select Logging options.
    - **Plugin Debug Logging** will log additional messages to the Homebridge log.
    - **Display Service Details for all discovered device services** will log sorted information about all services for each discovered device.  
      (This info is used to add support for other appliances.)
    - **Display Service Details for only refrigerator services** will only log sorted information about all services for refrigerator.
    - **Display Service Details for only dishwasher services** will only log sorted information about all services for dishwasher.

- Save plugin config and restart child bridge.

Or manually edit the config file with

```
{
    "name": "GE SmartHQ",
    "redirectUri": "http://localhost:8888/callback",
    "addControlLock": true,
    "addConvertibleDrawer": true,
    "addDispenserLight": true,
    "addDoorSensor": true,
    "addIceMaker": true,
    "addInteriorLight": true,
    "addSabbathMode": true,
    "addTemperatureUnits": true,
    "addEnergyMonitor": true,
    "addTurboCool": true,
    "addWaterFilter": true,
    "addAlerts": true,
    "addDwSabbath": true,
    "addDwSound": true,
    "addDwFanFresh": true,
    "addDwControlLock": true,
    "debug": true,
    "clientId": "your client Id",
    "clientSecret": "your client Secret",
    "_bridge": {
        "name": "Homebridge GE SmartHQ",
        "username": "0E:1B:48:E5:A4:B9",
        "port": 50928
    },
    "debugServicesFridge": false,
    "debugServicesDishwasher": false,
    "debugServicesAll": false,
    "platform": "SmartHqPlatform"
}
```

## Initial Authentication

- If an access token and refresh token have been created using the instructions of Step 3 [Get Started - SmartHQ Docs](https://docs.smarthq.com/get-started/) they can be copied to the corresponding fields in a file named 'smarthq.tokens.json' and saved in the current working directory of the NodeJS process (usually _~/.homebridge/_ or _/var/lib/homebridge/_). A sample file can be obtained from the repository as 'smarthq.tokens.json'.
- Both access and refresh tokens must be copied to the token file.
- If the smarthq.tokens.json file is created manually the log messages shown below will not appear since an access token is available.

(_If access token does not exist_). Check the Homebridge log for a highlighted localhost URL.

```
=======================================================================
Click to login for SmartHQ Auth setup ===>: http://localhost:8888/login
=======================================================================
```

Click on the URL to be redirected to a SmartHQ authorization screen.
Login to your SmartHQ account to complete the process.
Once an access (and refresh) token have been saved this step will only be needed if the file
used to store your tokens is deleted.
When an access token expires the plugin will use the refresh token to obtain a new access token automatically.

## Notifications (for refrigerators)

API device alerts are monitored for the following conditions:

- Door left open
- Temperature alert (either fridge or freezer)
- Water pitcher leak
- Filter maintenance
- Firmware

If selected during configuration, switches are added that will be turned on temporarily  
when a corresponding alert is triggered.
Using these switches in conjunction with a 3rd party service (e.g PushOver, PushCutter etc)  
an Apple Home automation can be set up to issue notifications for your iOS devices.

These switches will appear in Accessories as _Alert Door_, _Alert Temp_, _Alert Leak_, _Alert Filter_, _Alert Firm_

## Documentation

[SmartHQ Documentation](https://developer.smarthq.com/)

[SmartHQ Data Model](https://docs.smarthq.com/data-model/overview/)

## Notes

(for air conditioners)  
For air conditioner models that support a DRY mode if the user attempts to change the temperature while in DRY mode, the mode will be set to COOL and the temperature will be adjusted.

(for dehumidifiers)
Model used is GE 25 pt. Residential Dehumidifier ADSE25WWT

(for refrigerator)

The _water filter maintenance_ option uses the Filter Maintenance Service in the Homebridge API.  
The service exists in HomeKit but has not been implemented in the Apple Home app.  
If selected in the plugin config you will notice a tile on the Homebridge Accessories page but there  
will not be any tile/device shown in the Home app.

2/11/26 Added a lightbulb service Brightness characteristic to show remaining water filter %. (this will be displayed in HomeKit)
12/16/26 Added door contact sensor to detect open doors (useful for automations)

## Acknowledgements

[donavanbecker](https://github.com/donavanbecker) for the excellent 'ge-smarthq' pkg.  
[evan robert](https://github.com/actuallyevan) for contributing initial air conditioner device code.  
[colemccarron](https://github.com/colemccarron) for contributing initial dehumidifier code.   
[michael werle](https://github.com/mkw) for door contact sensor & thermostat fix for single purpose refr or freezer.

## Feedback

If you have any feedback, please reach out at: ceb40win@outlook.com

If you have GE smart appliances other than refrigerator or dishwasher you can capture
the following information (after adding the appliance to your SmartHQ account)

- Update the plugin config to select _'Display Service Details for all discovered device services'_
- Restart the child bridge.
- Copy log output including 'SmartHQ Discovered device: _newDevice_ Model: _deviceModelNumber_'  
  plus all logged services and forward the file to me.
  As my time permits I will attempt to add support for new devices.

Or fork the repository to add support for other devices.
