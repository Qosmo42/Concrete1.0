import os
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET

import support
from support import captured, read, write

add_dmndi = support.load('add_dmndi_under_test', 'tools/add_dmndi.py')
add_bpmndi = support.load('add_bpmndi_under_test', 'tools/add_bpmndi.py')
dmnlib = support.load('dmnlib_under_test', 'tools/dmnlib.py')

DMN_NS = 'https://www.omg.org/spec/DMN/20230324/MODEL/'


def dmn_file(decisions, root_tag='<definitions xmlns="%s" id="m" name="M" namespace="urn:m">' % DMN_NS):
    parts = [dmnlib.inputdata('in1', 'Amount', 'number')] + decisions
    text = '<?xml version="1.0" encoding="UTF-8"?>\n' + root_tag + '\n  ' + '\n  '.join(parts) + '\n</definitions>\n'
    return write(os.path.join(tempfile.mkdtemp(), 'm.dmn'), text)


def run(tool, path):
    with captured() as (out, _):
        tool.add(path)
    return out.getvalue()


def attr_ids(xml_text, tag, attr):
    return {e.get(attr) for e in ET.fromstring(xml_text).iter() if e.tag.endswith('}' + tag)}


class DmnLib(unittest.TestCase):
    def parse(self, fragment):
        return ET.fromstring('<definitions xmlns="%s">%s</definitions>' % (DMN_NS, fragment))

    def test_a_single_output_table_has_no_output_type(self):
        d = dmnlib.table('d', 'Fee', 'number', [('input', 'in1')], [('Amount', 'Amount', 'number')], [('Fee', 'number')], [(['>0'], ['1'])])
        out = self.parse(d).find('.//{%s}output' % DMN_NS)
        self.assertIsNone(out.get('typeRef'), 'Kogito warns about a typeRef on a single output')

    def test_a_multiple_output_table_types_every_output(self):
        d = dmnlib.table('d', 'Fine', 'Fine', [('input', 'in1')], [('Amount', 'Amount', 'number')],
                         [('amount', 'number'), ('points', 'number')], [(['>0'], ['1', '2'])])
        outs = self.parse(d).findall('.//{%s}output' % DMN_NS)
        self.assertEqual(['number', 'number'], [o.get('typeRef') for o in outs])

    def test_special_characters_in_feel_expressions_are_escaped(self):
        d = dmnlib.literal('d', 'Check', 'boolean', [('input', 'in1')], 'Amount < 5 and "a&b" != ""')
        self.assertEqual('Amount < 5 and "a&b" != ""', self.parse(d).find('.//{%s}text' % DMN_NS).text)

    def test_table_rows_become_rules_with_matching_entries(self):
        d = dmnlib.table('d', 'T', 'string', [('input', 'in1')], [('Amount', 'Amount', 'number')], [('T', 'string')],
                         [(['<10'], ['"low"']), (['>=10'], ['"high"'])])
        rules = self.parse(d).findall('.//{%s}rule' % DMN_NS)
        self.assertEqual(2, len(rules))
        self.assertEqual(['"low"', '"high"'], [r.find('{%s}outputEntry/{%s}text' % (DMN_NS, DMN_NS)).text for r in rules])

    def test_requirements_point_at_inputs_and_decisions(self):
        d = dmnlib.literal('d2', 'B', 'number', [('input', 'in1'), ('decision', 'd1')], '1')
        refs = [(c.tag.split('}')[1], c.get('href')) for c in self.parse(d).iter() if c.get('href')]
        self.assertEqual([('requiredInput', '#in1'), ('requiredDecision', '#d1')], refs)

    def test_item_definitions_for_structures_and_constrained_values(self):
        self.assertEqual(2, self.parse(dmnlib.itemdef('t', 'tT', comps=[('a', 'string'), ('b', 'number')])).__len__() and
                         len(self.parse(dmnlib.itemdef('t', 'tT', comps=[('a', 'string'), ('b', 'number')])).findall('.//{%s}itemComponent' % DMN_NS)))
        allowed = self.parse(dmnlib.itemdef('t', 'tCol', typeref='string', allowed='"R","G"'))
        self.assertEqual('"R","G"', allowed.find('.//{%s}allowedValues/{%s}text' % (DMN_NS, DMN_NS)).text)

    def test_model_wraps_parts_in_a_well_formed_definitions_element(self):
        text = dmnlib.model('Core Banking', 'urn:cb', [dmnlib.inputdata('i', 'X', 'number')])
        root = ET.fromstring(text)
        self.assertEqual('Core Banking', root.get('name'))
        self.assertEqual('urn:cb', root.get('namespace'))
        self.assertEqual('core-banking', root.get('id'))


class DmnDiagram(unittest.TestCase):
    def two_level(self):
        fee = dmnlib.table('d1', 'Fee', 'number', [('input', 'in1')], [('Amount', 'Amount', 'number')], [('Fee', 'number')], [(['>0'], ['1'])])
        total = dmnlib.literal('d2', 'Total', 'number', [('input', 'in1'), ('decision', 'd1')], 'Amount + Fee')
        return dmn_file([fee, total])

    def test_every_node_gets_a_shape_and_every_requirement_an_edge(self):
        path = self.two_level()
        self.assertIn('added DMNDI', run(add_dmndi, path))
        text = read(path)
        ET.fromstring(text)  # still well-formed
        self.assertEqual({'in1', 'd1', 'd2'}, attr_ids(text, 'DMNShape', 'dmnElementRef'))
        edges = attr_ids(text, 'DMNEdge', 'dmnElementRef')
        self.assertEqual({'d1-req-in1', 'd2-req-in1', 'd2-req-d1'}, edges)

    def test_inputs_are_on_the_top_row_and_decisions_sit_below_what_they_require(self):
        path = self.two_level()
        run(add_dmndi, path)
        y = {s.get('dmnElementRef'): int(float(s.find('{https://www.omg.org/spec/DMN/20230324/DC/}Bounds').get('y')))
             if s.find('{https://www.omg.org/spec/DMN/20230324/DC/}Bounds') is not None else None
             for s in ET.fromstring(read(path)).iter() if s.tag.endswith('}DMNShape')}
        # the Bounds element lives in the 2018 DC namespace in this file
        bounds = {s.get('dmnElementRef'): int(float(next(b for b in s if b.tag.endswith('}Bounds')).get('y')))
                  for s in ET.fromstring(read(path)).iter() if s.tag.endswith('}DMNShape')}
        self.assertLess(bounds['in1'], bounds['d1'])
        self.assertLess(bounds['d1'], bounds['d2'])

    def test_running_it_twice_does_not_add_a_second_diagram(self):
        path = self.two_level()
        run(add_dmndi, path)
        once = read(path)
        self.assertIn('skip', run(add_dmndi, path))
        self.assertEqual(once, read(path))

    def test_the_three_diagram_namespaces_are_declared_exactly_once(self):
        path = self.two_level()
        run(add_dmndi, path)
        text = read(path)
        for prefix in ('dmndi', 'dc', 'di'):
            self.assertEqual(1, len(re.findall(r'xmlns:%s=' % prefix, text)), prefix)

    def test_a_root_element_whose_attributes_start_on_a_new_line_still_gets_its_namespaces(self):
        root = '<definitions\n    xmlns="%s"\n    id="m" name="M" namespace="urn:m">' % DMN_NS
        path = dmn_file([dmnlib.literal('d1', 'Out', 'number', [('input', 'in1')], '1')], root_tag=root)
        run(add_dmndi, path)
        ET.fromstring(read(path))  # an undeclared prefix would make this raise

    def test_a_prefixed_root_element_is_supported(self):
        path = write(os.path.join(tempfile.mkdtemp(), 'p.dmn'),
                     '<dmn:definitions xmlns:dmn="%s" id="m" name="M" namespace="urn:m">'
                     '<dmn:inputData id="i" name="X"><dmn:variable id="iv" name="X" typeRef="number"/></dmn:inputData>'
                     '</dmn:definitions>' % DMN_NS)
        run(add_dmndi, path)
        text = read(path)
        ET.fromstring(text)
        self.assertEqual({'i'}, attr_ids(text, 'DMNShape', 'dmnElementRef'))

    def test_a_model_with_a_cycle_does_not_loop_forever(self):
        a = dmnlib.literal('a', 'A', 'number', [('decision', 'b')], '1')
        b = dmnlib.literal('b', 'B', 'number', [('decision', 'a')], '1')
        path = dmn_file([a, b])
        run(add_dmndi, path)
        self.assertEqual({'in1', 'a', 'b'}, attr_ids(read(path), 'DMNShape', 'dmnElementRef'))


BPMN_NS = 'http://www.omg.org/spec/BPMN/20100524/MODEL'


def bpmn_file(prefix=''):
    p = prefix + ':' if prefix else ''
    xmlns = 'xmlns:%s="%s"' % (prefix, BPMN_NS) if prefix else 'xmlns="%s"' % BPMN_NS
    text = """<?xml version="1.0" encoding="UTF-8"?>
<P:definitions XMLNS id="d" targetNamespace="urn:t">
  <P:process id="flow" isExecutable="true">
    <P:startEvent id="start"/>
    <P:businessRuleTask id="rules" name="Rules"/>
    <P:exclusiveGateway id="gate"/>
    <P:endEvent id="done"/>
    <P:endEvent id="denied"/>
    <P:sequenceFlow id="f1" sourceRef="start" targetRef="rules"/>
    <P:sequenceFlow id="f2" sourceRef="rules" targetRef="gate"/>
    <P:sequenceFlow id="f3" sourceRef="gate" targetRef="done"/>
    <P:sequenceFlow id="f4" sourceRef="gate" targetRef="denied"/>
  </P:process>
</P:definitions>
""".replace('P:', p).replace('XMLNS', xmlns)
    return write(os.path.join(tempfile.mkdtemp(), 'flow.bpmn'), text)


class BpmnDiagram(unittest.TestCase):
    def bounds(self, text):
        out = {}
        for shape in ET.fromstring(text).iter():
            if shape.tag.endswith('}BPMNShape'):
                b = next(c for c in shape if c.tag.endswith('}Bounds'))
                out[shape.get('bpmnElement')] = (float(b.get('x')), float(b.get('y')))
        return out

    def test_every_node_gets_a_shape_and_every_flow_an_edge(self):
        path = bpmn_file()
        self.assertIn('added BPMNDI', run(add_bpmndi, path))
        text = read(path)
        ET.fromstring(text)
        self.assertEqual({'start', 'rules', 'gate', 'done', 'denied'}, attr_ids(text, 'BPMNShape', 'bpmnElement'))
        self.assertEqual({'f1', 'f2', 'f3', 'f4'}, attr_ids(text, 'BPMNEdge', 'bpmnElement'))

    def test_the_flow_runs_left_to_right(self):
        path = bpmn_file()
        run(add_bpmndi, path)
        b = self.bounds(read(path))
        self.assertLess(b['start'][0], b['rules'][0])
        self.assertLess(b['rules'][0], b['gate'][0])
        self.assertLess(b['gate'][0], b['done'][0])

    def test_branches_that_share_a_column_are_stacked(self):
        path = bpmn_file()
        run(add_bpmndi, path)
        b = self.bounds(read(path))
        self.assertEqual(b['done'][0], b['denied'][0])
        self.assertNotEqual(b['done'][1], b['denied'][1])

    def test_gateways_are_marked_visible(self):
        path = bpmn_file()
        run(add_bpmndi, path)
        shape = next(s for s in ET.fromstring(read(path)).iter() if s.tag.endswith('}BPMNShape') and s.get('bpmnElement') == 'gate')
        self.assertEqual('true', shape.get('isMarkerVisible'))

    def test_running_it_twice_does_not_add_a_second_diagram(self):
        path = bpmn_file()
        run(add_bpmndi, path)
        once = read(path)
        self.assertIn('skip', run(add_bpmndi, path))
        self.assertEqual(once, read(path))

    def test_a_prefixed_root_element_is_supported(self):
        path = bpmn_file(prefix='bpmn2')
        run(add_bpmndi, path)
        text = read(path)
        ET.fromstring(text)
        self.assertEqual({'f1', 'f2', 'f3', 'f4'}, attr_ids(text, 'BPMNEdge', 'bpmnElement'))
        self.assertTrue(text.rstrip().endswith('</bpmn2:definitions>'))

    def test_the_checked_in_templates_and_demos_all_have_diagrams(self):
        missing = []
        for base in (support.ROOT, os.path.join(support.ROOT, '..', 'kie-drools-demos')):
            for root, _, files in os.walk(base):
                if '/target/' in root + '/' or '/.git' in root:
                    continue
                for f in files:
                    if f.endswith('.bpmn') and 'BPMNDiagram' not in read(os.path.join(root, f)):
                        missing.append(os.path.join(root, f))
                    if f.endswith('.dmn') and 'DMNDI' not in read(os.path.join(root, f)) and 'build-resources' not in root:
                        missing.append(os.path.join(root, f))
        self.assertEqual([], missing, 'files the KIE editors would open as an empty canvas')


if __name__ == '__main__':
    unittest.main()
