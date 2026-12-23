.PHONY: package test deploy

node_image = node:22-alpine

src_files = $(shell find . -iname "*.js")
target/homebridge-monoprice-amp-inputs-1.0.0.tgz: package.json config.schema.json $(src_files)
	@mkdir -p target
	docker run -it --rm -v $$PWD:/opt/src -w /opt/src $(node_image) npm pack --pack-destination target

package: target/homebridge-monoprice-amp-inputs-1.0.0.tgz

test:
	docker run -it --rm -v $$PWD:/opt/src -w /opt/src $(node_image) node --test

DEPLOY_HOST=pi-homebridge.local
HB_STORAGE=/var/lib/homebridge
HB_BIN=/opt/homebridge/bin
deploy: target/homebridge-monoprice-amp-inputs-1.0.0.tgz
	@echo "Deploying to $(DEPLOY_HOST)"
	scp $< $(DEPLOY_HOST):/tmp/homebridge-monoprice-amp-inputs-latest.tgz
	ssh $(DEPLOY_HOST) "sudo -u homebridge env PATH=$(HB_BIN):/usr/bin:/bin npm install --prefix $(HB_STORAGE) /tmp/homebridge-monoprice-amp-inputs-latest.tgz && sudo systemctl restart homebridge"
