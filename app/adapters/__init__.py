"""Data adapters: deterministic replay, synthetic timetable, live RailRadar, Open-Meteo fog.

Replay and timetable are offline and deterministic. The live adapters
(``railradar``, ``weather``) are isolated behind ``AdapterUnavailable`` /
``None`` so their failures never affect replay or demo behaviour.
"""
