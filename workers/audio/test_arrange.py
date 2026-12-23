import unittest

from mido import Message, MetaMessage, MidiFile, MidiTrack

from arrange import analyse, lead_notes, fit_lines, compile_score


def fixture():
    # A type-0 file: accompaniment and lead share one track, with a tempo
    # change in the middle of a held note. A beat takes 0.5 then 1 second.
    midi = MidiFile(type=0, ticks_per_beat=480)
    track = MidiTrack()
    midi.tracks.append(track)
    track.append(MetaMessage("marker", text="Chorus", time=480))
    track.append(Message("note_on", channel=2, note=45))
    track.append(MetaMessage("lyrics", text="a"))
    track.append(Message("note_on", channel=3, note=60))
    track.append(MetaMessage("set_tempo", tempo=1000000, time=480))
    track.append(Message("note_on", channel=3, note=60, velocity=0, time=480))
    track.append(MetaMessage("lyrics", text="b"))
    track.append(Message("note_on", channel=3, note=62))
    track.append(Message("note_off", channel=3, note=62, time=480))
    track.append(Message("note_off", channel=2, note=45, time=240))
    track.append(MetaMessage("marker", text="Verse 2"))
    return midi


class ArrangementTests(unittest.TestCase):
    def test_reference_beats_track_and_shadow_mutes(self):
        midi = fixture()
        midi.type = 1
        for key in (64, 70):
            track = midi.add_track()
            track.append(Message("note_on", channel=3, note=key, time=480))
            track.append(Message("note_off", channel=3, note=key, time=960))
        plan = {
            "lead": [0, 3],
            "mute": [[2, 3]],
            "window": [0, 5],
            "sing": [1, 4],
            "phrases": [{"notes": 2, "reading": "アメ"}],
        }
        data, score = compile_score(midi, plan)
        self.assertEqual(score["frames"], 375)
        self.assertEqual(score["lines"][0]["ja"], "アメ")
        self.assertEqual([n["key"] for n in score["lines"][0]["notes"]], [60, 62])
        self.assertEqual(
            [msg.note for msg in data.backing if msg.type == "note_on"], [45, 64]
        )
        with self.assertRaisesRegex(ValueError, "channel"):
            analyse(midi, channel=3)

    def test_unknown_shadow_part_cannot_silently_leave_the_guide_in(self):
        with self.assertRaisesRegex(ValueError, "mute"):
            analyse(fixture(), lead=(0, 3), mute=((1, 2),))

    def test_join_after_is_one_based_within_each_phrase(self):
        midi = fixture()
        track = midi.tracks[0]
        track.insert(9, Message("note_on", channel=3, note=64, time=240))
        track.insert(10, Message("note_off", channel=3, note=64, time=240))
        plan = {
            "window": [0, 6],
            "sing": [1, 5],
            "lead": [0, 3],
            "phrases": [
                {"notes": 1, "reading": "カ"},
                {"notes": 2, "reading": "サダ", "join_after": [1]},
            ],
        }
        _, score = compile_score(midi, plan)
        notes = score["lines"][1]["notes"]
        self.assertEqual(notes[0]["end_frame"], 328)
        self.assertEqual(notes[0]["end_frame"], notes[1]["start_frame"])
        plan["phrases"][1]["join_after"] = [0]
        with self.assertRaisesRegex(ValueError, "join_after"):
            compile_score(midi, plan)

    def test_channel_selection_and_absolute_tempo_map(self):
        data = analyse(fixture())
        self.assertEqual(data.channel, 3)
        self.assertEqual(data.chorus, (0.5, 3.5))
        self.assertEqual(
            lead_notes(data, 0, 3.5),
            [
                {"key": 60, "start_frame": 47, "end_frame": 188},
                {"key": 62, "start_frame": 188, "end_frame": 281},
            ],
        )
        backing = list(data.backing)
        self.assertEqual([msg.channel for msg in backing if not msg.is_meta], [2, 2])
        self.assertAlmostEqual(sum(msg.time for msg in backing), 3.5)
        self.assertFalse(any(msg.type == "lyrics" for msg in backing))

    def test_ambiguous_melody_needs_manual_selection(self):
        midi = fixture()
        midi.tracks[0][:] = [
            MetaMessage("text", time=msg.time)
            if msg.type in ("lyrics", "marker")
            else msg
            for msg in midi.tracks[0]
        ]
        with self.assertRaisesRegex(ValueError, "channel"):
            analyse(midi)
        data = analyse(midi, channel=3)
        self.assertIsNone(data.chorus)
        self.assertEqual(len(lead_notes(data, 0, 3.5)), 2)
        with self.assertRaises(ValueError):
            analyse(midi, channel=9)

    def test_reviewed_lead_selection_and_holds_keep_the_backing_clock(self):
        data = analyse(fixture())
        data.notes = [
            (0, 0.1, 55),
            (0.5, 0.99, 60),
            (1, 1.5, 61),
            (2, 2.5, 62),
            (3, 3.4, 63),
        ]
        notes = lead_notes(data, 0, 3.5, onsets=(0.4, 2.9), join_frames=2, holds=(1,))
        self.assertEqual(
            [(n["start_frame"], n["end_frame"]) for n in notes],
            [(47, 94), (94, 188), (188, 234)],
        )
        self.assertEqual(len(data.notes), 5)

    def test_window_cannot_cut_a_sustained_note(self):
        data = analyse(fixture())
        with self.assertRaisesRegex(ValueError, "excerpt"):
            lead_notes(data, 1, 3.5)

    def test_polyphony_is_not_silently_flattened(self):
        midi = fixture()
        midi.tracks[0].insert(4, Message("note_on", channel=3, note=67))
        midi.tracks[0].insert(7, Message("note_off", channel=3, note=67))
        with self.assertRaises(ValueError):
            lead_notes(analyse(midi, channel=3), 0, 3.5)

    def test_lyrics_must_cover_every_note_and_fit(self):
        notes = lead_notes(analyse(fixture()), 0, 3.5)
        self.assertEqual(
            len(
                fit_lines(notes, [{"count": 2, "ja": "猫", "reading": "ネコ"}])[0][
                    "notes"
                ]
            ),
            2,
        )
        for count, reading in [(1, "ネ"), (2, "ネコネコネコ")]:
            with self.assertRaises(ValueError):
                fit_lines(notes, [{"count": count, "ja": "猫", "reading": reading}])
