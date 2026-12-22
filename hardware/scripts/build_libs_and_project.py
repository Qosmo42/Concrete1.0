#!/usr/bin/env python3
"""Create KiCad 10 project file, sym/fp-lib-tables, and custom libraries for Loxone Presence Sensor."""
import json
import os
from pathlib import Path

HW = Path("/home/vyzirac/.gemini/antigravity/scratch/loxone-presence-sensor/hardware")
FP_DIR = HW / "loxone_presence.pretty"
FP_DIR.mkdir(parents=True, exist_ok=True)

# 1. KiCad 10 project file with JLCPCB 4-layer design rules & netclasses
kicad_pro = {
    "board": {
        "3dviewports": [],
        "design_settings": {
            "defaults": {
                "board_outline_line_width": 0.1,
                "copper_line_width": 0.2,
                "copper_text_italic": False,
                "copper_text_size_h": 1.0,
                "copper_text_size_v": 1.0,
                "copper_text_thickness": 0.15,
                "silk_line_width": 0.15,
                "silk_text_size_h": 1.0,
                "silk_text_size_v": 1.0,
                "silk_text_thickness": 0.15,
            },
            "diff_pair_dimensions": [
                {"gap": 0.2, "via_gap": 0.25, "width": 0.3}
            ],
            "rules": {
                "min_clearance": 0.127,
                "min_copper_edge_clearance": 0.3,
                "min_hole_clearance": 0.25,
                "min_hole_to_hole": 0.25,
                "min_microvia_diameter": 0.2,
                "min_microvia_drill": 0.1,
                "min_silk_clearance": 0.1,
                "min_through_hole_diameter": 0.3,
                "min_track_width": 0.127,
                "min_via_annular_width": 0.1,
                "min_via_diameter": 0.45,
                "solder_mask_clearance": 0.05,
                "solder_mask_min_width": 0.1,
            },
            "track_widths": [0.0, 0.2, 0.3, 0.5, 1.0, 2.5],
            "via_dimensions": [
                {"diameter": 0.0, "drill": 0.0},
                {"diameter": 0.6, "drill": 0.3},
                {"diameter": 0.8, "drill": 0.4},
            ],
        },
        "layer_presets": [],
    },
    "boards": [],
    "cvpcb": {"equivalence_files": []},
    "erc": {
        "erc_exclusions": [],
        "meta": {"version": 0},
        "pin_map": [
            [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2],
            [0, 2, 0, 1, 0, 0, 1, 0, 2, 2, 1, 2],
            [0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 2],
            [0, 1, 0, 0, 0, 0, 1, 1, 2, 1, 1, 2],
            [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2],
            [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
            [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 2],
            [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 2],
            [0, 2, 1, 2, 0, 0, 1, 0, 2, 2, 2, 2],
            [0, 2, 0, 1, 0, 0, 1, 0, 2, 0, 0, 2],
            [0, 1, 1, 1, 0, 0, 1, 0, 2, 0, 0, 2],
            [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
        ],
        "rule_severities": {
            "bus_definition_conflict": "error",
            "bus_entry_needed": "error",
            "bus_to_bus_conflict": "error",
            "bus_to_net_conflict": "error",
            "conflicting_netclass": "error",
            "different_unit_footprint": "error",
            "different_unit_net": "error",
            "duplicate_reference": "error",
            "duplicate_sheet_names": "error",
            "endpoint_off_grid": "warning",
            "extra_units": "error",
            "global_label_dangling": "warning",
            "hier_label_mismatch": "error",
            "label_dangling": "error",
            "lib_symbol_issues": "warning",
            "missing_bidi_pin": "warning",
            "missing_input_pin": "warning",
            "missing_power_pin": "error",
            "missing_unit": "warning",
            "multiple_net_names": "warning",
            "net_not_bus_member": "error",
            "no_connect_connected": "warning",
            "no_connect_dangling": "warning",
            "pin_not_connected": "error",
            "pin_not_driven": "error",
            "pin_to_pin": "warning",
            "power_pin_not_driven": "error",
            "similar_labels": "warning",
            "unannotated": "error",
            "unit_value_mismatch": "error",
            "unresolved_variable": "error",
            "wire_dangling": "error",
        },
    },
    "libraries": {"pinned_footprint_libs": [], "pinned_symbol_libs": []},
    "meta": {"filename": "loxone-presence-sensor.kicad_pro", "version": 1},
    "net_settings": {
        "classes": [
            {
                "bus_width": 12,
                "clearance": 0.2,
                "diff_pair_gap": 0.2,
                "diff_pair_via_gap": 0.25,
                "diff_pair_width": 0.3,
                "line_style": 0,
                "microvia_diameter": 0.3,
                "microvia_drill": 0.1,
                "name": "Default",
                "pcb_color": "rgba(0, 0, 0, 0.000)",
                "schematic_color": "rgba(0, 0, 0, 0.000)",
                "track_width": 0.25,
                "via_diameter": 0.6,
                "via_drill": 0.3,
                "wire_width": 6,
            },
            {
                "bus_width": 12,
                "clearance": 0.25,
                "diff_pair_gap": 0.2,
                "diff_pair_via_gap": 0.25,
                "diff_pair_width": 0.3,
                "line_style": 0,
                "microvia_diameter": 0.3,
                "microvia_drill": 0.1,
                "name": "Power_24V",
                "pcb_color": "rgba(0, 0, 0, 0.000)",
                "schematic_color": "rgba(0, 0, 0, 0.000)",
                "track_width": 2.5,
                "via_diameter": 0.8,
                "via_drill": 0.4,
                "wire_width": 6,
            },
            {
                "bus_width": 12,
                "clearance": 0.2,
                "diff_pair_gap": 0.2,
                "diff_pair_via_gap": 0.25,
                "diff_pair_width": 0.3,
                "line_style": 0,
                "microvia_diameter": 0.3,
                "microvia_drill": 0.1,
                "name": "Power_Rail",
                "pcb_color": "rgba(0, 0, 0, 0.000)",
                "schematic_color": "rgba(0, 0, 0, 0.000)",
                "track_width": 0.5,
                "via_diameter": 0.6,
                "via_drill": 0.3,
                "wire_width": 6,
            },
            {
                "bus_width": 12,
                "clearance": 0.2,
                "diff_pair_gap": 0.2,
                "diff_pair_via_gap": 0.25,
                "diff_pair_width": 0.3,
                "line_style": 0,
                "microvia_diameter": 0.3,
                "microvia_drill": 0.1,
                "name": "Tree_Diff",
                "pcb_color": "rgba(0, 0, 0, 0.000)",
                "schematic_color": "rgba(0, 0, 0, 0.000)",
                "track_width": 0.3,
                "via_diameter": 0.6,
                "via_drill": 0.3,
                "wire_width": 6,
            },
        ],
        "meta": {"version": 3},
        "net_colors": None,
        "netclass_assignments": {
            "+24V": ["Power_24V"],
            "+24V_PROT": ["Power_Rail"],
            "+5V": ["Power_Rail"],
            "+3V3": ["Power_Rail"],
            "GND": ["Power_Rail"],
            "TREE+": ["Tree_Diff"],
            "TREE-": ["Tree_Diff"],
        },
        "netclass_patterns": [],
    },
    "pcbnew": {"last_paths": {}, "page_layout_descr_file": ""},
    "schematic": {
        "drawing": {"default_line_thickness": 6.0, "default_text_size": 50.0},
        "legacy_lib_dir": "",
        "legacy_lib_list": [],
        "meta": {"version": 1},
    },
    "sheets": [["e5b3f8c0-1111-4444-8888-000000000001", "Root"]],
    "text_variables": {},
}
(HW / "loxone-presence-sensor.kicad_pro").write_text(json.dumps(kicad_pro, indent=2) + "\n")

# 2. Project-local sym-lib-table & fp-lib-table
(HW / "sym-lib-table").write_text(
    '(sym_lib_table\n'
    '  (version 7)\n'
    '  (lib (name "loxone_presence")(type "KiCad")(uri "${KIPRJMOD}/loxone_presence.kicad_sym")(options "")(descr "Loxone Presence Sensor custom symbols"))\n'
    ')\n'
)
(HW / "fp-lib-table").write_text(
    '(fp_lib_table\n'
    '  (version 7)\n'
    '  (lib (name "loxone_presence")(type "KiCad")(uri "${KIPRJMOD}/loxone_presence.pretty")(options "")(descr "Loxone Presence Sensor custom footprints"))\n'
    ')\n'
)

# 3. Custom symbols: VEML7700-TT, EKMC1603111, HLK-LD2410C
sym_lib = """(kicad_symbol_lib
  (version 20231120)
  (generator "loxone_presence_gen")
  (generator_version "1.0")
  (symbol "VEML7700-TT"
    (exclude_from_sim no)
    (in_bom yes)
    (on_board yes)
    (property "Reference" "U" (at 0 6.35 0) (effects (font (size 1.27 1.27))))
    (property "Value" "VEML7700-TT" (at 0 -6.35 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "loxone_presence:Vishay_VEML7700-TT" (at 0 -8.89 0) (effects (font (size 1.27 1.27)) hide))
    (property "Datasheet" "https://www.vishay.com/docs/84286/veml7700.pdf" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (property "Description" "High Accuracy Ambient Light Sensor, I2C 0x10, Top View" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (symbol "VEML7700-TT_0_1"
      (rectangle (start -5.08 5.08) (end 5.08 -5.08) (stroke (width 0.254) (type default)) (fill (type background)))
    )
    (symbol "VEML7700-TT_1_1"
      (pin input line (at -7.62 2.54 0) (length 2.54) (name "SCL" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 7.62 270) (length 2.54) (name "VDD" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 -7.62 90) (length 2.54) (name "GND" (effects (font (size 1.27 1.27)))) (number "3" (effects (font (size 1.27 1.27)))))
      (pin bidirectional line (at -7.62 -2.54 0) (length 2.54) (name "SDA" (effects (font (size 1.27 1.27)))) (number "4" (effects (font (size 1.27 1.27)))))
    )
  )
  (symbol "EKMC1603111"
    (exclude_from_sim no)
    (in_bom yes)
    (on_board yes)
    (property "Reference" "U" (at 0 6.35 0) (effects (font (size 1.27 1.27))))
    (property "Value" "EKMC1603111" (at 0 -6.35 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "loxone_presence:Panasonic_EKMC1603111" (at 0 -8.89 0) (effects (font (size 1.27 1.27)) hide))
    (property "Datasheet" "https://industrial.panasonic.com/cdbs/www-data/pdf/EWA0000/EWA0000C27.pdf" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (property "Description" "Panasonic PaPIRs Digital Motion Sensor, 170uA, White Lens" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (symbol "EKMC1603111_0_1"
      (rectangle (start -5.08 5.08) (end 5.08 -5.08) (stroke (width 0.254) (type default)) (fill (type background)))
    )
    (symbol "EKMC1603111_1_1"
      (pin power_in line (at 0 7.62 270) (length 2.54) (name "VDD" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin output line (at 7.62 0 180) (length 2.54) (name "OUT" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 -7.62 90) (length 2.54) (name "GND" (effects (font (size 1.27 1.27)))) (number "3" (effects (font (size 1.27 1.27)))))
    )
  )
  (symbol "HLK-LD2410C"
    (exclude_from_sim no)
    (in_bom yes)
    (on_board yes)
    (property "Reference" "U" (at 0 8.89 0) (effects (font (size 1.27 1.27))))
    (property "Value" "HLK-LD2410C" (at 0 -8.89 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "loxone_presence:HiLink_HLK-LD2410C" (at 0 -11.43 0) (effects (font (size 1.27 1.27)) hide))
    (property "Datasheet" "https://www.hlktech.net/index.php?id=1095" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (property "Description" "Hi-Link 24GHz mmWave Human Presence Radar Module, 5V, UART 256000 baud" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
    (symbol "HLK-LD2410C_0_1"
      (rectangle (start -6.35 7.62) (end 6.35 -7.62) (stroke (width 0.254) (type default)) (fill (type background)))
    )
    (symbol "HLK-LD2410C_1_1"
      (pin output line (at -8.89 2.54 0) (length 2.54) (name "TXD" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin input line (at -8.89 0 0) (length 2.54) (name "RXD" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
      (pin output line (at -8.89 -2.54 0) (length 2.54) (name "OUT" (effects (font (size 1.27 1.27)))) (number "3" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 -10.16 90) (length 2.54) (name "GND" (effects (font (size 1.27 1.27)))) (number "4" (effects (font (size 1.27 1.27)))))
      (pin power_in line (at 0 10.16 270) (length 2.54) (name "VCC" (effects (font (size 1.27 1.27)))) (number "5" (effects (font (size 1.27 1.27)))))
    )
  )
)
"""
(HW / "loxone_presence.kicad_sym").write_text(sym_lib)

# 4. Custom Footprints
# 4a. Vishay VEML7700-TT: 6.8 x 2.35 mm, 4 pads inline at 1.8 mm pitch, pad 0.7 x 1.6 mm
veml_fp = """(footprint "Vishay_VEML7700-TT"
  (version 20240108)
  (generator "loxone_presence_gen")
  (layer "F.Cu")
  (descr "Vishay VEML7700-TT Ambient Light Sensor, 6.8x2.35mm, 1.8mm pitch")
  (attr smd)
  (fp_text reference "REF**" (at 0 -2.6) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
  (fp_text value "VEML7700-TT" (at 0 2.6) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))
  (fp_rect (start -3.4 -1.175) (end 3.4 1.175) (stroke (width 0.12) (type solid)) (fill none) (layer "F.Fab"))
  (fp_rect (start -3.55 -1.35) (end 3.55 1.35) (stroke (width 0.15) (type solid)) (fill none) (layer "F.SilkS"))
  (fp_circle (center -3.9 -0.8) (end -3.7 -0.8) (stroke (width 0.2) (type solid)) (fill solid) (layer "F.SilkS"))
  (fp_rect (start -3.8 -1.6) (end 3.8 1.6) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))
  (pad "1" smd roundrect (at -2.7 0) (size 0.7 1.6) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.15))
  (pad "2" smd roundrect (at -0.9 0) (size 0.7 1.6) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.15))
  (pad "3" smd roundrect (at 0.9 0) (size 0.7 1.6) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.15))
  (pad "4" smd roundrect (at 2.7 0) (size 0.7 1.6) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.15))
)
"""
(FP_DIR / "Vishay_VEML7700-TT.kicad_mod").write_text(veml_fp)

# 4b. Panasonic EKMC1603111: 3 THT leads on 5.08 mm PCD (R=2.54 mm), Ø 11.0 mm base
ekmc_fp = """(footprint "Panasonic_EKMC1603111"
  (version 20240108)
  (generator "loxone_presence_gen")
  (layer "F.Cu")
  (descr "Panasonic EKMC1603111 PaPIRs Motion Sensor, 5.08mm PCD, 11mm dia")
  (attr through_hole)
  (fp_text reference "REF**" (at 0 -6.8) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
  (fp_text value "EKMC1603111" (at 0 6.8) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))
  (fp_circle (center 0 0) (end 5.5 0) (stroke (width 0.12) (type solid)) (fill none) (layer "F.Fab"))
  (fp_circle (center 0 0) (end 5.7 0) (stroke (width 0.15) (type solid)) (fill none) (layer "F.SilkS"))
  (fp_circle (center 0 0) (end 6.2 0) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))
  (fp_circle (center -4.2 0) (end -3.9 0) (stroke (width 0.2) (type solid)) (fill solid) (layer "F.SilkS"))
  (pad "1" thru_hole rect (at -2.54 0) (size 1.6 1.6) (drill 0.9) (layers "*.Cu" "*.Mask"))
  (pad "2" thru_hole circle (at 0 2.54) (size 1.6 1.6) (drill 0.9) (layers "*.Cu" "*.Mask"))
  (pad "3" thru_hole circle (at 2.54 0) (size 1.6 1.6) (drill 0.9) (layers "*.Cu" "*.Mask"))
)
"""
(FP_DIR / "Panasonic_EKMC1603111.kicad_mod").write_text(ekmc_fp)

# 4c. Hi-Link HLK-LD2410C: 22.0 x 16.0 mm module, 5-pin 2.54 mm THT header along bottom edge
ld2410_fp = """(footprint "HiLink_HLK-LD2410C"
  (version 20240108)
  (generator "loxone_presence_gen")
  (layer "F.Cu")
  (descr "Hi-Link HLK-LD2410C 24GHz mmWave Radar, 22x16mm, 5-pin 2.54mm header")
  (attr through_hole)
  (fp_text reference "REF**" (at 0 -9.2) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
  (fp_text value "HLK-LD2410C" (at 0 9.2) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))
  (fp_rect (start -11.0 -8.0) (end 11.0 8.0) (stroke (width 0.12) (type solid)) (fill none) (layer "F.Fab"))
  (fp_rect (start -11.15 -8.15) (end 11.15 8.15) (stroke (width 0.15) (type solid)) (fill none) (layer "F.SilkS"))
  (fp_rect (start -11.5 -8.5) (end 11.5 8.5) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))
  (pad "1" thru_hole rect (at -5.08 6.5) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask"))
  (pad "2" thru_hole circle (at -2.54 6.5) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask"))
  (pad "3" thru_hole circle (at 0.0 6.5) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask"))
  (pad "4" thru_hole circle (at 2.54 6.5) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask"))
  (pad "5" thru_hole circle (at 5.08 6.5) (size 1.7 1.7) (drill 1.0) (layers "*.Cu" "*.Mask"))
)
"""
(FP_DIR / "HiLink_HLK-LD2410C.kicad_mod").write_text(ld2410_fp)

print("Created project, sym-lib-table, fp-lib-table, custom symbols and footprints in", HW)
