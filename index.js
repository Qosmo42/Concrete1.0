const http = require('http');
const querystring = require('querystring');

module.exports = (api) => {
  api.registerPlatform('MonopriceAmpInputs', MonopriceAmpInputs);
};

class MonopriceAmpInputs {
  constructor(log, config, api) {
    this.log = log;
    this.config = config;
    this.api = api;

    this.Service = this.api.hap.Service;
    this.Characteristic = this.api.hap.Characteristic;
    this.httpAgent = new http.Agent({ keepAlive: true, maxSockets: 8 });

    const tvName = config.name;

    // generate a UUID
    const uuid = this.api.hap.uuid.generate('homebridge:monoprice-amp-inputs' + tvName);

    // create the accessory
    this.tvAccessory = new api.platformAccessory(tvName, uuid);

    // set the accessory category
    this.tvAccessory.category = this.api.hap.Categories.TELEVISION;

    // add the tv service
    const tvService = this.tvAccessory.addService(this.Service.Television);

    // set the tv name
    tvService.setCharacteristic(this.Characteristic.ConfiguredName, tvName);

    // set sleep discovery characteristic
    tvService.setCharacteristic(this.Characteristic.SleepDiscoveryMode, this.Characteristic.SleepDiscoveryMode.ALWAYS_DISCOVERABLE);

    // handle on / off events using the Active characteristic
    tvService.getCharacteristic(this.Characteristic.Active)
    .onGet(this.handlePowerGet.bind(this))
    .onSet(this.handlePowerSet.bind(this));

    tvService.setCharacteristic(this.Characteristic.ActiveIdentifier, 1);

    // handle input source changes
    tvService.getCharacteristic(this.Characteristic.ActiveIdentifier)
      .onGet(this.handleInputGet.bind(this))
      .onSet(this.handleInputSet.bind(this));

    // define inputs according to config
    config.inputs.forEach((input, idx) => {
      this.log.info('defining input for ' + input.label);
      let inputService = new this.Service.InputSource(this.Service.InputSource, `input_${idx}`);
      inputService
        .setCharacteristic(this.Characteristic.Identifier, input.id)
        .setCharacteristic(this.Characteristic.ConfiguredName, input.label)
        .setCharacteristic(this.Characteristic.IsConfigured, this.Characteristic.IsConfigured.CONFIGURED)
        .setCharacteristic(this.Characteristic.InputSourceType, this.Characteristic.InputSourceType.APPLICATION);
      tvService.addLinkedService(inputService);
      this.tvAccessory.addService(inputService);
    });

    this.api.publishExternalAccessories('monoprice-amp-inputs', [this.tvAccessory]);
  }

  handlePowerGet() {
    this.log.info('get Power');
    return this.request('GET', '/power')
      .then((v) => {
        return v.trim() == "true" ? 1 : 0;
      });
  }

  handlePowerSet(value) {
    this.log.info('set Power to ' + value);
    return this.request('PUT', '/power', {'power': value})
      .then(() => undefined);
  }

  handleInputGet() {
    this.log.info('get Active Identifier');
    return this.request('GET', '/zones/10/source').then(parseInt);
  }

  handleInputSet(value) {
    this.log.info('set Active Identifier to ' + value);
    return this.request('PUT', '/zones/10/source', {'source': value})
      .then(() => undefined);
  }

  request(method, path, params) {
    return new Promise((resolve, reject) => {
      let url = new URL(path, this.config.url);
      this.log.debug('Making request to: '+url.href);
      let options = {method: method, agent: this.httpAgent};
      var reqBody;
      if (params) {
        reqBody = querystring.stringify(params);
        options['headers'] = {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(reqBody)
        };
      }
      let req = http.request(url, options, (res) => {
        let respBody = '';
        res.on('data', (chunk) => { respBody += chunk });
        res.on('end', () => {
          if (res.statusCode != 200) {
            this.log.warn(`${url.href} returned response code: ${res.statusCode}`);
            reject(new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE));
          } else {
            this.log.debug('response body: '+respBody);
            resolve(respBody);
          }
        });
      });
      req.on('error', (e) => {
        this.log.warn("request error "+e);
        reject(new this.api.hap.HapStatusError(this.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE));
      });
      if (reqBody) {
        req.write(reqBody);
      }
      req.end();
    })
  }
}