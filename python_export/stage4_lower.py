"""Lower fixed-shape Can group-1 temporal convolution to one aligned, quantizable GEMM."""

import re

import numpy as np
from onnx import helper, numpy_helper


def can_input_length(name):
    """Length of the temporal feature map at this convolution in the Can U-Net."""
    match = re.search(r"/(down|up)_modules\.(\d+)\.", name)
    if match:
        stage = int(match.group(2))
        return 16 // (2**stage) if match.group(1) == "down" else 4 * (2**stage)
    if "/mid_modules." in name:
        return 4
    if "/final_conv/" in name:
        return 16
    raise ValueError(f"Unknown Can U-Net temporal layer: {name}")


def lower_convolution(node, input_length, weight, bias, *, alignment=16):
    """Return graph nodes, index/shape constants, aligned [out,K*in] weight and bias.

    The caller stores and/or quantizes the new GEMM's weights using output axis 0.
    A and B use the same kernel-major, input-channel-minor ordering. Invalid
    convolution windows (including stride-misaligned ConvTranspose taps) gather
    one appended all-zero input row. Additional padded rows and columns are
    cropped on output. Batch size 1 is the inference contract.
    """
    if node.op_type not in ("Conv", "ConvTranspose") or len(node.input) != 3 or len(node.output) != 1:
        raise ValueError("Expected one fixed-shape, biased Conv or ConvTranspose")
    attr = {a.name: helper.get_attribute_value(a) for a in node.attribute}
    if attr.get("group", 1) != 1 or attr.get("auto_pad", b"NOTSET") != b"NOTSET":
        raise ValueError("This lowering requires group=1 and explicit 1D padding")
    if weight.ndim != 3 or input_length <= 0 or alignment <= 0:
        raise ValueError("Invalid 1D convolution weight, length or alignment")
    kernel = weight.shape[-1]
    if list(attr.get("kernel_shape", [kernel])) != [kernel]:
        raise ValueError("Weight kernel dimension does not match ONNX kernel_shape")
    (stride,) = attr.get("strides", [1])
    (dilation,) = attr.get("dilations", [1])
    pad_left, pad_right = attr.get("pads", [0, 0])
    effective = (kernel - 1) * dilation + 1
    if node.op_type == "Conv":
        cout, cin = weight.shape[:2]
        output_length = (input_length + pad_left + pad_right - effective) // stride + 1
        times = np.arange(output_length)[:, None] * stride - pad_left + np.arange(kernel) * dilation
        valid = (times >= 0) & (times < input_length)
        matrix = weight.transpose(0, 2, 1)
    else:
        cin, cout = weight.shape[:2]
        (output_padding,) = attr.get("output_padding", [0])
        output_length = stride * (input_length - 1) + output_padding + effective - pad_left - pad_right
        if attr.get("output_shape", [output_length]) != [output_length]:
            raise ValueError("Unsupported ConvTranspose shape override")
        numer = np.arange(output_length)[:, None] + pad_left - np.arange(kernel) * dilation
        times = numer // stride
        valid = (numer % stride == 0) & (times >= 0) & (times < input_length)
        matrix = weight.transpose(1, 2, 0)

    if output_length < 1 or bias.shape != (cout,):
        raise ValueError("Invalid output dimensions")

    def ceil(n):
        return (n + alignment - 1) // alignment * alignment

    m, n, k = ceil(output_length), ceil(cout), ceil(kernel * cin)
    W = np.zeros((n, k), dtype=weight.dtype)
    # Write directly into the aligned matrix so transposing a large kernel
    # never requires a second full-sized contiguous copy.
    for tap in range(kernel):
        W[:cout, tap * cin : (tap + 1) * cin] = matrix[:, tap, :]
    B = np.zeros(n, dtype=bias.dtype)
    B[:cout] = bias
    nodes, constants = [], []
    prefix = node.name + "__Lower/"

    def ints(name, values):
        full = prefix + name
        constants.append(numpy_helper.from_array(np.asarray(values, dtype=np.int64), full))
        return full

    def op(kind, name, inputs, **attributes):
        out = prefix + name
        nodes.append(helper.make_node(kind, inputs, [out], name=out, **attributes))
        return out

    x = op("Transpose", "to_NLC", [node.input[0]], perm=[0, 2, 1])
    x = op("Reshape", "to_LC", [x, ints("LC", [input_length, cin])])
    if not (
        kernel == 1
        and output_length == input_length
        and np.array_equal(times[:, 0], np.arange(input_length))
        and valid.all()
    ):
        if not valid.all():
            x = op("Pad", "append_zero", [x, ints("zero_row_pads", [0, 0, 1, 0])])
        indices = np.where(valid, times, input_length)
        x = op("Gather", "window", [x, ints("time_indices", indices)], axis=0)
        x = op("Reshape", "flatten_window", [x, ints("MK", [output_length, kernel * cin])])
    if m != output_length or k != kernel * cin:
        x = op("Pad", "align_MK", [x, ints("tensorcore_pads", [0, 0, m - output_length, k - kernel * cin])])
    y = prefix + "matrix_product"
    nodes.append(
        helper.make_node(
            "Gemm", [x, node.input[1] + "__gemm", node.input[2] + "__gemm"], [y], name=node.name, transB=1
        )
    )
    if m != output_length or n != cout:
        y = op(
            "Slice",
            "crop_output",
            [y, ints("start", [0, 0]), ints("end", [output_length, cout]), ints("axes", [0, 1])],
        )
    y = op("Transpose", "to_CL", [y], perm=[1, 0])
    nodes.append(
        helper.make_node(
            "Reshape", [y, ints("NCL", [1, cout, output_length])], [node.output[0]], name=prefix + "to_NCL"
        )
    )
    return nodes, constants, W, B
