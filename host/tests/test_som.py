from io import BytesIO

import pytest
from PIL import Image

from phone_agent.device.protocol import ObserveResult, UiNode
from phone_agent.device.som import (
    annotate_screenshot,
    format_semantic_tree,
    project_bounds,
)

SCREEN = (1080, 2388)
IMAGE = (488, 1080)


def test_coordinate_projection(node):
    assert project_bounds(node["bounds"], SCREEN, IMAGE) == (416, 986, 477, 1026)
    assert project_bounds([-20, -80, 540, 1194], SCREEN, IMAGE) == (0, 0, 244, 540)
    assert project_bounds([540, 1194, 1090, 2400], SCREEN, IMAGE) == (
        244,
        540,
        488,
        1080,
    )


@pytest.mark.parametrize("flag", ["clickable", "editable", "checkable", "scrollable"])
def test_visible_badge_and_clear_center(jpeg, node, flag):
    node["clickable"] = False
    node[flag] = True
    marked = annotate_screenshot(jpeg, [UiNode(**node)], SCREEN)
    with Image.open(BytesIO(marked)) as image:
        assert image.format == "JPEG"
        assert image.size == IMAGE
        assert image.crop((416, 964, 446, 986)).getextrema()[0][0] < 70
        assert image.crop((416, 990, 418, 1010)).getextrema()[0][0] < 170
        assert min(image.getpixel((446, 1006))) > 240


def test_edges_and_noninteractive_text(jpeg, node):
    nodes = [
        UiNode(**(node | {"id": 350, "bounds": [1070, 2375, 1100, 2400]})),
        UiNode(**(node | {"id": 2, "bounds": [-50, -40, 20, 40]})),
        UiNode(**(node | {"id": 3, "clickable": False, "role": "text"})),
    ]
    with Image.open(BytesIO(annotate_screenshot(jpeg, nodes, SCREEN))) as image:
        assert image.crop((440, 1040, 488, 1080)).getextrema()[0][0] < 70
        assert image.crop((0, 0, 35, 25)).getextrema()[0][0] < 70
        assert image.crop((415, 960, 478, 1028)).getextrema()[0][0] > 240


def test_semantic_tree(observation):
    obs = ObserveResult.model_validate(observation)
    assert format_semantic_tree(obs).splitlines() == [
        "com.tencent.mm/.ui.LauncherUI keyboard=off",
        '[1] button "发送" (tap) [920,2180,1056,2268]',
    ]
    obs.nodes[0].text = '第一行\n"第二行"'
    assert format_semantic_tree(obs).splitlines()[1] == (
        r'[1] button "第一行\n\"第二行\"" (tap) [920,2180,1056,2268]'
    )
