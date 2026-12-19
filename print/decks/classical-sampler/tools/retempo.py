# usage: retempo.py in.mid out.mid bpm  -- replaces every tempo event with one quarter-note tempo
import mido, sys
m = mido.MidiFile(sys.argv[1]); t = mido.bpm2tempo(float(sys.argv[3]))
for tr in m.tracks:
    for msg in tr:
        if msg.type == 'set_tempo': msg.tempo = t
m.save(sys.argv[2]); print(sys.argv[2], round(m.length, 1), 's')
