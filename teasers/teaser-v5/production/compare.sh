#!/bin/zsh
# A listening proof with three repetitions of exactly the same 360 source frames.
set -euo pipefail
cd "${0:A:h}/.."
export PATH=/opt/homebrew/bin:$PATH
if [[ ! -s work/IN.ttf ]]; then
  mkdir -p work
  python3.12 production/type.py >work/type-proof.log
fi
video="trim=start_frame=840:end_frame=1200,setpts=PTS-STARTPTS,fps=30,scale=960:720:flags=lanczos,pad=960:820:0:0:0x112e2a,setsar=1"
audio="atrim=start_sample=672000:end_sample=960000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.028,afade=t=out:st=5.90:d=0.1"
counter="drawtext=fontfile=work/IN.ttf:fontsize=34:fontcolor=0x92cabb:x=38:y=770-th/2"
title="drawtext=fontfile=work/IN.ttf:fontsize=41:fontcolor=0xf6f1e9:x=165:y=770-th/2"
ffmpeg -y -nostdin -hide_banner -v error -xerror \
    -i SHRINCS-Desktop-X.mp4 -i minimal/SHRINCS-Minimal-X.mp4 -i minimal/SHRINCS-Interface-X.mp4 \
    -filter_complex "
    [0:v]$video,split=3[s0][s1][s2];
    [s0]${counter}:text='1 / 3',${title}:text='Original score'[v0];
    [s1]${counter}:text='2 / 3',${title}:text='Soft keys + clicks'[v1];
    [s2]${counter}:text='3 / 3',${title}:text='Clicks + motion'[v2];
    [0:a]${audio}[a0];[1:a]${audio}[a1];[2:a]${audio}[a2];
    [v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]" \
    -map "[v]" -map "[a]" -c:v libx264 -preset veryfast -threads 5 -crf 18 -g 60 -pix_fmt yuv420p \
    -color_primaries bt709 -colorspace bt709 -color_trc bt709 \
    -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart \
    -metadata title='SHRINCS Explained · Sound comparison' minimal/Compare.mp4
ffprobe -hide_banner -v error -of json -show_entries stream=duration,nb_frames,width,height,sample_rate:format=size minimal/Compare.mp4
