// Read-only Cypher queries of step 2 for task M2U-B, with the parameters of this task filled in.
// They are the queries of query_kg.py, in the order it runs them. query_kg.py also applies the checks
// and orders the results; these statements only show what is read from the graph.
// Each statement ends with a semicolon and can be run on its own in the Neo4j browser or cypher-shell.

// Q1 Source endpoint by uid (query_kg.py checks that exactly one is found).
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_modbus_source'}) RETURN properties(e) AS e ORDER BY e.uid;

// Q2 Target endpoint by uid.
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_opcua_m2u_target'}) RETURN properties(e) AS e ORDER BY e.uid;

// Q3 Source endpoint with its protocol and storage policy.
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_modbus_source'})-[:USES_PROTOCOL]->(p:Protocol)
OPTIONAL MATCH (e)-[:HAS_STORAGE_POLICY]->(sp:StoragePolicy)
RETURN properties(e) AS e, properties(p) AS p, properties(sp) AS sp;

// Q4 Target endpoint with its protocol and storage policy.
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_opcua_m2u_target'})-[:USES_PROTOCOL]->(p:Protocol)
OPTIONAL MATCH (e)-[:HAS_STORAGE_POLICY]->(sp:StoragePolicy)
RETURN properties(e) AS e, properties(p) AS p, properties(sp) AS sp;

// Q5 Deployment profile of the source endpoint (exactly one is required).
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_modbus_source'})-[:HAS_PROFILE]->(pr:DeploymentProfile)
RETURN properties(pr) AS pr ORDER BY pr.uid;

// Q6 Deployment profile of the target endpoint.
MATCH (e:Endpoint {uid:'endpoint:zinc_v2_opcua_m2u_target'})-[:HAS_PROFILE]->(pr:DeploymentProfile)
RETURN properties(pr) AS pr ORDER BY pr.uid;

// Q7 Specification documents and items of the source protocol (no protocol_version is set, so all are kept).
MATCH (p:Protocol {name:'Modbus TCP'})-[:HAS_SPEC]->(s:ProtocolSpec)-[:HAS_ITEM]->(i:SpecItem)
RETURN properties(s) AS s, properties(i) AS i
ORDER BY s.uid, i.uid;

// Q8 Specification documents and items of the target protocol.
MATCH (p:Protocol {name:'OPC UA'})-[:HAS_SPEC]->(s:ProtocolSpec)-[:HAS_ITEM]->(i:SpecItem)
RETURN properties(s) AS s, properties(i) AS i
ORDER BY s.uid, i.uid;

// Q9 Devices in the graph with their number of top-level points (the task names its device explicitly).
MATCH (d:Device)
OPTIONAL MATCH (d)-[:HAS_POINT]->(p:SemanticPoint)
RETURN d.uid AS uid, d.asset_id AS asset_id, d.name AS name,
       d.device_kind AS device_kind, count(p) AS n_top
ORDER BY d.uid;

// Q10 Top-level points of the device.
MATCH (d:Device {uid:'device:zinc_smelting_expanded_v2'})-[:HAS_POINT]->(p:SemanticPoint) RETURN p.uid AS u ORDER BY p.uid;

// Q11 Pre-check of one listed mapping, here the stirrer speed: mode, status, input and output bindings with
// their endpoints, and the number of output bindings that represent a top-level point of the device.
// query_kg.py runs it once for each of the eight mappings of the task list.
MATCH (am:AddressMapping {uid:'map:zinc_smelting_expanded_v2:m2u_co_stirrer_speed'})
OPTIONAL MATCH (sb:EndpointBinding)-[:SOURCE_INPUT]->(am)
OPTIONAL MATCH (sbe:Endpoint)-[:HAS_BINDING]->(sb)
WITH am, collect(DISTINCT [sb.uid, sbe.uid]) AS ins
OPTIONAL MATCH (am)-[:TARGET_OUTPUT]->(tb:EndpointBinding)
OPTIONAL MATCH (tbe:Endpoint)-[:HAS_BINDING]->(tb)
WITH am, ins, collect(DISTINCT [tb.uid, tbe.uid]) AS outs
OPTIONAL MATCH (am)-[:TARGET_OUTPUT]->(tr:EndpointBinding)-[:REPRESENTS]->(cp:SemanticPoint)
               <-[:HAS_POINT]-(:Device {uid:'device:zinc_smelting_expanded_v2'})
RETURN am.uid AS u, am.mode AS mode, am.status AS status, ins, outs,
       count(DISTINCT tr) AS n_top_out;

// Q12 Pre-check of one listed rule, here the rule of the stirrer speed; run once for each of the three listed rules.
MATCH (tr:TransformRule {uid:'rule:tr_words10_float32x5_be'}) RETURN tr.uid AS u, tr.validation_status AS vs;

// Q13 Point-mode mappings between the two endpoints for the device's points (none for this task).
MATCH (d:Device {uid:'device:zinc_smelting_expanded_v2'})-[:HAS_POINT]->(pt:SemanticPoint)
MATCH (pt)<-[:MAPS_POINT]-(am:AddressMapping {mode:'point'})
MATCH (se:Endpoint {uid:'endpoint:zinc_v2_modbus_source'})-[:HAS_BINDING]->(bs:EndpointBinding)-[:REPRESENTS]->(pt)
MATCH (te:Endpoint {uid:'endpoint:zinc_v2_opcua_m2u_target'})-[:HAS_BINDING]->(bt:EndpointBinding)-[:REPRESENTS]->(pt)
MATCH (am)-[:HAS_BINDING]->(bs)
MATCH (am)-[:HAS_BINDING]->(bt)
RETURN properties(am) AS am, properties(pt) AS pt,
       properties(bs) AS bs, properties(bt) AS bt
ORDER BY am.uid, bs.uid, bt.uid;

// Q14 Directed mappings between the two endpoints with their input bindings, output bindings and rules
// (all candidates; query_kg.py then keeps exactly the mappings of the task list).
MATCH (d:Device {uid:'device:zinc_smelting_expanded_v2'})-[:HAS_POINT]->(cp:SemanticPoint)
MATCH (te:Endpoint {uid:'endpoint:zinc_v2_opcua_m2u_target'})-[:HAS_BINDING]->(tb:EndpointBinding)-[:REPRESENTS]->(cp)
MATCH (tb)<-[t:TARGET_OUTPUT]-(am:AddressMapping {mode:'directed'})
WHERE true
MATCH (am)<-[si:SOURCE_INPUT]-(sb:EndpointBinding)<-[:HAS_BINDING]-(se:Endpoint {uid:'endpoint:zinc_v2_modbus_source'})
WITH cp, am, tb, t,
     collect(DISTINCT {binding: properties(sb), rel: properties(si)}) AS inputs
OPTIONAL MATCH (am)-[u:USES_RULE]->(tr:TransformRule)
WITH cp, am, inputs,
     collect(DISTINCT {binding: properties(tb), rel: properties(t)}) AS outputs,
     [x IN collect({rule: properties(tr), `order`: u.order}) WHERE x.rule IS NOT NULL] AS rules
RETURN properties(cp) AS cp, properties(am) AS am, inputs, outputs, rules
ORDER BY am.uid;

// Q15 Components of one composite point, here the stirrer speed array; run once for each top-level point of the task.
MATCH (cp:SemanticPoint {uid:'point:zinc_smelting_expanded_v2:m2u_co_stirrer_speed'})-[hc:HAS_COMPONENT]->(c:SemanticPoint)
RETURN properties(c) AS p, properties(hc) AS rel;

// Q16 Subgraph of the stirrer speed array, as drawn in the paper's figure of the knowledge instance: from the
// source endpoint bindings through the address mapping and transform rule to the target binding and its point,
// with the deployment profiles, the storage policy and one specification item on each side.
MATCH (m:AddressMapping {uid: 'map:zinc_smelting_expanded_v2:m2u_co_stirrer_speed'})
MATCH p1 = (se:Endpoint)-[:HAS_BINDING]->(:EndpointBinding)-[:SOURCE_INPUT]->(m)
MATCH p2 = (m)-[:TARGET_OUTPUT]->(tb:EndpointBinding)<-[:HAS_BINDING]-(te:Endpoint)
OPTIONAL MATCH p3 = (m)-[:USES_RULE]->(:TransformRule)
OPTIONAL MATCH p4 = (tb)-[:REPRESENTS]->(sp:SemanticPoint)<-[:HAS_POINT]-(:Device)
OPTIONAL MATCH p5 = (sp)-[:HAS_COMPONENT]->(:SemanticPoint)
OPTIONAL MATCH p6 = (se)-[:HAS_PROFILE]->(:DeploymentProfile)
OPTIONAL MATCH p7 = (te)-[:HAS_PROFILE]->(:DeploymentProfile)
OPTIONAL MATCH p8 = (te)-[:HAS_STORAGE_POLICY]->(:StoragePolicy)
OPTIONAL MATCH p9 = (se)-[:USES_PROTOCOL]->(:Protocol)-[:HAS_SPEC]->(:ProtocolSpec {uid: 'spec:modbus_tcp:app_protocol_v1_1b3'})-[:HAS_ITEM]->(:SpecItem {uid: 'item:spec:modbus_tcp:app_protocol_v1_1b3:limits.fc03_read_quantity_max'})
OPTIONAL MATCH p10 = (te)-[:USES_PROTOCOL]->(:Protocol)-[:HAS_SPEC]->(:ProtocolSpec {uid: 'spec:opc_ua:part4_v1_05_07'})-[:HAS_ITEM]->(:SpecItem {uid: 'item:spec:opc_ua:part4_v1_05_07:interaction.write_service'})
RETURN p1, p2, p3, p4, p5, p6, p7, p8, p9, p10;
