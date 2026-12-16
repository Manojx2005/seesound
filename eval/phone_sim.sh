#!/usr/bin/env bash
# Make a clip sound roughly like a phone recording in a loud room (a stand-in until we have real phone clips):
# low cut at 150 Hz (small mic), automatic gain control (strong compression with make-up gain),
# light clipping (loud gigs overload phone mics), then 64 kbit/s mono AAC, decoded back to WAV.
# Usage: eval/phone_sim.sh input.(wav|mp3|m4a) output.wav
set -euo pipefail
in="$1"; out="$2"
tmp="$(mktemp --suffix=.m4a)"
trap 'rm -f "$tmp"' EXIT
ffmpeg -loglevel error -y -i "$in" -ac 1 -ar 44100 \
  -af "highpass=f=150:poles=2,acompressor=threshold=-30dB:ratio=8:attack=5:release=300:makeup=12dB,asoftclip=type=tanh:threshold=0.7,alimiter=limit=0.95" \
  -c:a aac -b:a 64k "$tmp"
ffmpeg -loglevel error -y -i "$tmp" -ac 1 -ar 44100 "$out"
