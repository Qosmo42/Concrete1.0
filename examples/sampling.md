# 采样频率与频谱折叠

对正弦信号进行均匀采样时，连续时间中相差整数倍采样频率的两个分量，会在离散序列中产生相同的相位增量。单靠采样后的序列，无法判断原信号属于哪个频带。

## 频率映射

设采样频率为 $f_s$，输入频率为 $f_0$。将观测频率折叠至第一奈奎斯特区间，可得

$$
f_{\mathrm{obs}} = \min_{k\in\mathbb{Z}}\,\left| f_0-k f_s\right|,
\qquad 0\leq f_{\mathrm{obs}}\leq \frac{f_s}{2}.
$$

以 $8\,\mathrm{kHz}$ 采样时，输入的 $6\,\mathrm{kHz}$ 正弦波与 $2\,\mathrm{kHz}$ 正弦波在离散域中只差一个符号。若通带覆盖后者，数字低通滤波器也会保留前者的混叠分量。

| 输入频率 | 采样频率 | 观测频率 | 频谱位置 |
|:---------|---------:|---------:|:---------|
| 2 kHz    | 8 kHz    | 2 kHz    | 基带     |
| 6 kHz    | 8 kHz    | 2 kHz    | 折叠     |
| 6 kHz    | 16 kHz   | 6 kHz    | 基带     |

## 滤波器的位置

采样前的模拟滤波器限制输入带宽。采样后的数字滤波器负责分离仍可区分的频率分量。要避免上表第二行的误判，可以在模数转换之前衰减高频分量，也可以提高采样频率，为模拟滤波器留出更宽的过渡带。

**设计取舍**　过渡带越宽，达到同样阻带衰减所需的阶数通常越低。较高的采样率同时会增加数据吞吐量。

# Sampling and aliasing

A high-frequency tone can fall inside the passband after sampling. Test the acquisition chain with two tones on opposite sides of the Nyquist limit. The folded tone is indistinguishable from a genuine baseband component once both occupy the same discrete frequency.
