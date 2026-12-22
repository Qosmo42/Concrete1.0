"""Match the Can PH arena visuals in robosuite 1.4.1 to the training data."""

from pathlib import Path
import xml.etree.ElementTree as ET


def _training_visuals(xml):
    # Values from /data/demo_0.attrs["model_file"] in the official Can PH image HDF5.
    root = ET.fromstring(xml)
    for name, filename in (("texplane", "wood-tiles.png"), ("tex-light-gray-plaster", "cream-plaster.png")):
        texture = root.find(f"./asset/texture[@name='{name}']")
        if texture is None:
            raise ValueError(f"Missing Can arena texture {name}")
        texture.set("file", str(Path(texture.attrib["file"]).with_name(filename)))

    world = root.find("worldbody")
    for light in world.findall("light"):
        world.remove(light)
    for position in ("1 1 4", "-3 -3 4"):
        ET.SubElement(
            world,
            "light",
            pos=position,
            dir="0 -0.14834 -0.988936",
            diffuse="0.8 0.8 0.8",
            castshadow="false",
        )
    return ET.tostring(root, encoding="unicode")


def restore_training_scene(env):
    """Rebuild the arena once, then use soft resets for seeded evaluation."""
    env.env.set_xml_processor(_training_visuals)
    env.env.hard_reset = True
    env.reset()
    env.env.hard_reset = False
