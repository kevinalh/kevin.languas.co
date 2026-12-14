---
title: A minimalist tuner
description: Vibe coded project created out of frustration
date: 2026-12-13
draft: false
---

So for a long time I wanted to re-take doing some bass and guitar covers and upload them online, as a hobby. I uploaded a few
to YouTube as a kid and I wanted to do many more, but the setup always took some effort and
time. Setting up the camera, plugging in my instrument and checking that it sounds good, capturing the background
music, then audio edition and finally mixing the video. And the many takes sometimes you have to make because you mess
up in the middle, or you realize after you're done that it sounds weird because some songs happen to not to tune to
[A440](<https://en.wikipedia.org/wiki/A440_(pitch_standard)>).

[Joy Division - Disorder](https://www.youtube.com/watch?v=5BIElTtN6Fs "This is the song that made me discover that there are tunings outside 440Hz. Apparently it's 448Hz.")

And then there was the quintessential midwest emo song, [Never Meant](https://www.youtube.com/watch?v=p-SWkpGKdP8),
with one guitar tuned to FACGCE and another to DAEAC#D. Such a beautiful song, and such beautiful tunings. I remember
not wanting to switch to standard for a few hours, just playing random breezy chords for fun.

But it's a tuning change, so an extra step in the cover work. Each step is small by itself but it all adds up, especially
when it's a weekday night and you're already tired.

## Software is cheap now

Last week I automated most of the cover recording process into a single executable that invokes [OBS](https://obsproject.com/)
and does some Lua scripting magic. It worked quite nicely and I'm happy with how it turned out. It was made, of course,
vibe-coding with Claude. Some nice [PinkPantheress Tiny Desk Concert](https://www.youtube.com/watch?v=56fJw8HUGuU) cover
came out of it.

But today I wanted to make a video playing some Limp Bizkit, and I had to tune to A#C#F#BE. There was a nice YouTube
video with tabs and the tuning within the description. I wanted to just copy and paste it somewhere and get to work.
But I didn't find any tool online allowing me to do so.

![Illustration of how I wanted to copy the tuning from text](./images/2026-12-13-a-minimalist-tuner/copying.avif "Copying this into a tuner would've been magic")

I remember I used to like some chromatic tuner online that also allowed me to set the A4 Hz. But I always Googled for it
and I don't remember how it was called exactly. So it's lost in the void. I feel like every few months there's new
websites doing the same thing popping up in the top of the search results, and most of them are not great.
The most useless ones in my case are the ones that only have the option to tune to standard.

There's also an Android app I liked and I actually paid for it when I was in university. You had to pay to get custom
tunings!

All I wanted was something with these properties

- Lets me tune into whatever beautiful combination the math/prog rockers come up with, without restrictions
- Allows me to set A4 pitch to something other than 440Hz
- Is a web application so I can use my monitor's input directly
- Doesn't restrict me to just 4 strings bass, first-class 5 string bass support!
- Free (optional)

And if it lets me just copy and paste the tuning from somewhere else, that would be class. I also kind of find weird
that most tools are just guitar, bass and ukulele. What if I'm tuning a [charango](https://en.wikipedia.org/wiki/Charango)?
So no instrument bias is a plus.

It's very likely that there's already some tool like this. In fact I asked Gemini about it and it found one tool that
gets close, except for the last two points.

But I also wanted to add some personal touch to it. FACGCE is a rare tuning but I still like it enough for it to be a
preset, for example. Well, [all software is free now](https://matduggan.com/so-all-software-is-free-as-in-money-now/)
right? I spent some hours in the afternoon prompting Claude and a nice little [tuner](../tuner) came out of it.

![Screenshot of the tuner](./images/2026-12-13-a-minimalist-tuner/tuner-itself.avif "Minimalist but very flexible tuner")

It looks very simple, and in fact it is. But it has all the aforementioned properties which makes it great for my use
case.

So yeah, next time I need a tuner I no longer need to Google around, just use [this little personal tool](../tuner)!
