// Constraints and indexes of the knowledge graph (Neo4j 4.4 syntax).
// load_graph.py runs every statement of this file before it writes any node.

// uid is unique for each of the 11 node labels
CREATE CONSTRAINT protocol_uid IF NOT EXISTS FOR (n:Protocol) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT protocolspec_uid IF NOT EXISTS FOR (n:ProtocolSpec) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT specitem_uid IF NOT EXISTS FOR (n:SpecItem) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT endpoint_uid IF NOT EXISTS FOR (n:Endpoint) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT deploymentprofile_uid IF NOT EXISTS FOR (n:DeploymentProfile) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT semanticpoint_uid IF NOT EXISTS FOR (n:SemanticPoint) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT endpointbinding_uid IF NOT EXISTS FOR (n:EndpointBinding) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT addressmapping_uid IF NOT EXISTS FOR (n:AddressMapping) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT transformrule_uid IF NOT EXISTS FOR (n:TransformRule) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT storagepolicy_uid IF NOT EXISTS FOR (n:StoragePolicy) REQUIRE n.uid IS UNIQUE;
CREATE CONSTRAINT device_uid IF NOT EXISTS FOR (n:Device) REQUIRE n.uid IS UNIQUE;

// names: unique only for Protocol; one asset id per Device
CREATE CONSTRAINT protocol_name IF NOT EXISTS FOR (n:Protocol) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT device_asset_id IF NOT EXISTS FOR (n:Device) REQUIRE n.asset_id IS UNIQUE;

// plain indexes
CREATE INDEX endpoint_name_idx IF NOT EXISTS FOR (n:Endpoint) ON (n.name);
CREATE INDEX transformrule_name_idx IF NOT EXISTS FOR (n:TransformRule) ON (n.name);
CREATE INDEX semanticpoint_name_idx IF NOT EXISTS FOR (n:SemanticPoint) ON (n.name);
CREATE INDEX protocolspec_protocol_idx IF NOT EXISTS FOR (n:ProtocolSpec) ON (n.protocol_name);
CREATE INDEX specitem_category_idx IF NOT EXISTS FOR (n:SpecItem) ON (n.category);
CREATE INDEX specitem_itemkey_idx IF NOT EXISTS FOR (n:SpecItem) ON (n.item_key);
CREATE INDEX endpointbinding_endpoint_idx IF NOT EXISTS FOR (n:EndpointBinding) ON (n.endpoint_name);
CREATE INDEX endpointbinding_address_idx IF NOT EXISTS FOR (n:EndpointBinding) ON (n.address);
