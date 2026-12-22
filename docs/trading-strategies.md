# Trading Strategies - v214 Enhanced

## Overview
Multi-factor adaptive strategies tailored per asset class. Combines trend, momentum, volatility, volume, and regime information into a scored signal (buy/sell/hold).

## Key Indicators (implemented)
- RSI, MACD histogram, Bollinger %B, Stochastic, ATR, ADX
- TRIX proxy, PVT proxy
- Schaff Trend Cycle (STC) proxy, Klinger Volume Oscillator (KVO) proxy (from v213)
- **New in v214:** Percentage Price Oscillator (PPO) proxy, Volume Oscillator proxy
- Multi-horizon trend (5/10/20/50/100/200) with SMA/EMA + adaptive weighting per regime/asset class + volume influence + price-volume confluence
- Regime classification (trending / high_vol / ranging)
- Anomaly detection with extremes across indicators including new ones

## Asset-Class Specific Weighting
Refined weights emphasizing:
- Higher trend + multi-horizon/STC/TRIX/PPO for major/perp/layer
- Higher momentum + volume/KVO/Volume Osc for high_vol/meme/ai
- Higher mean-reversion + volume for stable
- Elevated volume factor across classes

## Scoring & Signals
Composite tanh-normalized score with adaptive thresholds and anomaly dampening (now including PPO/Volume Osc extremes).

All signals informational only. Paper-trading focused. No execution.
