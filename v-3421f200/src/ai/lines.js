// Every line anyone can say. One source of truth for the AI crew, the subtitles and the voice renderer
// (tools/voices/* turns this file into assets/audio/voices/*.mp3 + voices.json).
//
// How hard a corner is, in both directions of the conversation:
//   soft left  <  left  <  HARD left (or "left, left, LEFT!")  <  U-turn left
//
// The tone: two mates in a car that is too fast for them. Plain words, no rally jargon, PG.
// Each entry: id -> [subtitle, heat, spoken?]
//   heat    0 = calm, 0.5 = raised voice, 1 = screaming
//   spoken  only when the text-to-speech engine needs different spelling from the subtitle
//
// `.a .b .c` are interchangeable variants: ask for them with pick('nav.turn.L2').
//
// Lines that belong to one kind of country carry its name: 'nav.hello.snow.a'. What is on the glass there is called
// by Place.glass: 'nav.mud.dust.a', 'drv.blind.rain.a'. local() mixes them with those that fit anywhere.

/** @type {Record<string, [string, number, string?]>} */
export const NAV = {
  // ---- calls: early warning, spoken a few seconds before the corner ----
  'nav.turn.L1.a': ['Soft left.', 0.25],
  'nav.turn.L1.b': ['Soft left coming.', 0.25],
  'nav.turn.L1.c': ['Easy left.', 0.2],
  'nav.turn.R1.a': ['Soft right.', 0.25],
  'nav.turn.R1.b': ['Soft right coming.', 0.25],
  'nav.turn.R1.c': ['Easy right.', 0.2],
  'nav.turn.L2.a': ['Left! Left!', 0.55],
  'nav.turn.L2.b': ['Left coming up!', 0.45],
  'nav.turn.L2.c': ['Proper left here!', 0.45],
  'nav.turn.R2.a': ['Right! Right!', 0.55],
  'nav.turn.R2.b': ['Right coming up!', 0.45],
  'nav.turn.R2.c': ['Proper right here!', 0.45],
  'nav.turn.L3.a': ['Left! Left! LEFT!', 0.9],
  'nav.turn.L3.b': ['Hard left! Hard left!', 0.8],
  'nav.turn.L3.c': ['HARD left! Brake!', 0.85],
  'nav.turn.R3.a': ['Right! Right! RIGHT!', 0.9],
  'nav.turn.R3.b': ['Hard right! Hard right!', 0.8],
  'nav.turn.R3.c': ['HARD right! Brake!', 0.85],
  'nav.turn.LH.a': ['U-turn left! Brake!', 0.85],
  'nav.turn.LH.b': ['U-turn! Left! Slow down!', 0.85],
  'nav.turn.LH.c': ['Hairpin left! Brake!', 0.85],
  'nav.turn.RH.a': ['U-turn right! Brake!', 0.85],
  'nav.turn.RH.b': ['U-turn! Right! Slow down!', 0.85],
  'nav.turn.RH.c': ['Hairpin right! Brake!', 0.85],
  'nav.long.L': ['Long left. Keep it turning.', 0.4],
  'nav.long.R': ['Long right. Keep it turning.', 0.4],
  'nav.long.L.b': ['Looong left. Hold it, hold it.', 0.4],
  'nav.long.R.b': ['Looong right. Hold it, hold it.', 0.4],
  'nav.tight.L': ['Left, and it tightens!', 0.6],
  'nav.tight.R': ['Right, and it tightens!', 0.6],
  'nav.tight.L.b': ['Left! Careful, it gets tighter!', 0.65],
  'nav.tight.R.b': ['Right! Careful, it gets tighter!', 0.65],
  'nav.zigzag.L': ['Zigzag! Left, right, left!', 0.65],
  'nav.zigzag.R': ['Zigzag! Right, left, right!', 0.65],
  'nav.zigzag.L.b': ['Wiggly bit! Left, right, left!', 0.65],
  'nav.zigzag.R.b': ['Wiggly bit! Right, left, right!', 0.65],
  'nav.keep.L': ['Keep left! Keep left!', 0.65],
  'nav.keep.R': ['Keep right! Keep right!', 0.65],
  'nav.keep.L.b': ['Stay left! Stay left!', 0.65],
  'nav.keep.R.b': ['Stay right! Stay right!', 0.65],

  // ---- chained: "…into right" ----
  'nav.then.L1': ['Then soft left.', 0.3],
  'nav.then.R1': ['Then soft right.', 0.3],
  'nav.then.L2': ['Into left!', 0.55],
  'nav.then.R2': ['Into right!', 0.55],
  'nav.then.L3': ['Into HARD left!', 0.8],
  'nav.then.R3': ['Into HARD right!', 0.8],
  'nav.then.LH': ['Into a U-turn left!', 0.85],
  'nav.then.RH': ['Into a U-turn right!', 0.85],
  'nav.then.L1.b': ['And a soft left.', 0.3],
  'nav.then.R1.b': ['And a soft right.', 0.3],
  'nav.then.L2.b': ['Then left!', 0.55],
  'nav.then.R2.b': ['Then right!', 0.55],
  'nav.then.L2.c': ['Left next!', 0.55],
  'nav.then.R2.c': ['Right next!', 0.55],
  'nav.then.L3.b': ['Then HARD left!', 0.8],
  'nav.then.R3.b': ['Then HARD right!', 0.8],
  'nav.then.LH.b': ['Then a U-turn left! Slow!', 0.85],
  'nav.then.RH.b': ['Then a U-turn right! Slow!', 0.85],

  // ---- turn-in: right at the corner, when the driver should be on it ----
  'nav.now.L.a': ['Left!', 0.6],
  'nav.now.L.b': ['Left, now!', 0.7],
  'nav.now.R.a': ['Right!', 0.6],
  'nav.now.R.b': ['Right, now!', 0.7],
  'nav.panic.L.a': ['LEFT! LEFT! LEFT!', 1],
  'nav.panic.L.b': ['LEFT! TURN LEFT!', 1],
  'nav.panic.R.a': ['RIGHT! RIGHT! RIGHT!', 1],
  'nav.panic.R.b': ['RIGHT! TURN RIGHT!', 1],
  'nav.more.a': ['Turn more! MORE!', 0.8],
  'nav.more.b': ['Keep turning! Keep turning!', 0.75],
  'nav.wrong.L.a': ['No! The OTHER left!', 1],
  'nav.wrong.L.b': ['LEFT! Your OTHER left!', 1],
  'nav.wrong.R.a': ['No! The OTHER right!', 1],
  'nav.wrong.R.b': ['RIGHT! Your OTHER right!', 1],
  // he read it wrong, and corrects himself. .L means the road really goes left.
  'nav.slip.L.a': ['Right! No, wait. LEFT! LEFT!', 0.95],
  'nav.slip.L.b': ['Uh, right... no! LEFT! Sorry! LEFT!', 0.95],
  'nav.slip.R.a': ['Left! No, wait. RIGHT! RIGHT!', 0.95],
  'nav.slip.R.b': ['Uh, left... no! RIGHT! Sorry! RIGHT!', 0.95],

  // ---- straights, speed, jumps, mud ----
  'nav.straight.a': ['Straight! Flat out!', 0.6],
  'nav.straight.b': ['Straight on. Go, go, go!', 0.6],
  'nav.straight.c': ['Straight! Send it!', 0.65],
  'nav.straight.d': ['And straighten up.', 0.25],
  'nav.brake.a': ['Brake!', 0.8],
  'nav.brake.b': ['Brake! Brake! BRAKE!', 1],
  'nav.brake.c': ['Too fast! TOO FAST!', 0.95],
  'nav.brake.d': ['Slow down, slow down, slow down!', 0.85],
  'nav.jump.a': ['Jump! Keep it straight!', 0.65],
  'nav.jump.b': ['Jump coming!', 0.55],
  'nav.jump.c': ['Jump!', 0.7],
  'nav.jump.d': ['Jump ahead!', 0.55],
  'nav.jump.e': ['Another jump!', 0.6],
  'nav.jump.f': ['BIG jump! Straighten up!', 0.9],
  'nav.mud.a': ['Mud! Mud ahead!', 0.6],
  'nav.mud.b': ['Big puddle!', 0.55],
  'nav.mud.c': ['Puddle! Hold on!', 0.6],
  // the same call in other countries, by what ends up on the glass
  'nav.mud.snow.a': ['Drift! Snow on the road!', 0.65],
  'nav.mud.snow.b': ['Snowdrift! Hold on!', 0.6],
  'nav.mud.dust.a': ['Deep sand! Deep sand!', 0.65],
  'nav.mud.dust.b': ['Loose sand! Keep it moving!', 0.6],
  'nav.mud.rain.a': ['Water! Deep water!', 0.65],
  'nav.mud.rain.b': ['Big puddle! Really big!', 0.65],
  'nav.mud.gulls.a': ['Sand on the road!', 0.6],
  'nav.mud.husks.a': ['Straw! All over the road!', 0.65],
  'nav.mud.husks.b': ["Straw! It's slippery!", 0.6],
  // and when there is only time for one word
  'nav.splash.a': ['Mud!', 0.85],
  'nav.splash.snow.a': ['Drift!', 0.85],
  'nav.splash.dust.a': ['Sand!', 0.85],
  'nav.splash.rain.a': ['Water!', 0.85],
  'nav.splash.gulls.a': ['Sand!', 0.85],
  'nav.splash.husks.a': ['Straw!', 0.85],
  // things that come from above, or from the side
  'nav.gulls.a': ['Seagulls! SEAGULLS!', 0.85],
  'nav.gulls.b': ['Birds! Shut your mouth!', 0.8],
  'nav.sky.snow.a': ['Duck! Snow from the trees!', 0.75],
  'nav.sky.desert.a': ['Dust devil! Hold on!', 0.75],
  'nav.sky.desert.b': ['Tornado! Very small tornado!', 0.8],
  'nav.last': ['Last corner!', 0.6],
  'nav.near.a': ["That's the finish! Flat out!", 0.8],
  'nav.near.b': ['Finish line! Go, go, go!', 0.85],

  // ---- wipers: he has to let go of the map to do this ----
  'nav.wipe.a': ['Hang on, wipers!', 0.6],
  'nav.wipe.b': ["I'll get the wipers. Keep it straight!", 0.6],
  'nav.wipe.c': ["I can't read and wipe! Hold on!", 0.7],
  'nav.wipe.d': ['Okay, okay, wiping!', 0.65],
  'nav.wiped.a': ['There! Can you see?', 0.45],
  'nav.wiped.b': ["Clean! Where's the map?", 0.5],
  'nav.wiped.c': ['Done! Map, map, map...', 0.5],

  // ---- the door ----
  'nav.door.a': ["Door! My door's open!", 0.85],
  'nav.door.b': ['The door! THE DOOR!', 0.95],
  'nav.door.c': ["I'm falling out! I'm falling out!", 0.95],
  'nav.door.d': ['Not the door again!', 0.8],
  'nav.shut.a': ['Got it!', 0.5],
  'nav.shut.b': ['And STAY shut!', 0.7],
  'nav.shut.c': ["Door's shut!", 0.5],

  // ---- the tablet ----
  'nav.drop.a': ['I dropped the map!', 0.85],
  'nav.drop.b': ['Dropped it! I dropped it!', 0.9],
  'nav.drop.c': ["The tablet! It's on the floor!", 0.85],
  'nav.seek.a': ['Where is it, where is it...', 0.6],
  'nav.seek.b': ["It's under the seat!", 0.7],
  'nav.seek.c': ['Come here, you...', 0.45],
  'nav.grab.a': ['Got it! Okay!', 0.55],
  'nav.grab.b': ['Okay! Got the map!', 0.55],
  'nav.grab.c': ['Okay. Where are we?', 0.35],
  'nav.lost.a': ["It's gone! It went out the door!", 0.95],
  'nav.lost.b': ["The map! It's out the door!", 0.9],
  'nav.guess.a': ["I'm guessing now!", 0.7],
  'nav.guess.b': ['No idea! Follow the road!', 0.75],
  'nav.blind.L': ['Uh... left? LEFT!', 0.8],
  'nav.blind.R': ['Uh... right? RIGHT!', 0.8],
  'nav.blind.L.b': ['I think it was... left! Left!', 0.75],
  'nav.blind.R.b': ['I think it was... right! Right!', 0.75],

  // ---- reactions ----
  'nav.scare.a': ['Whoa, whoa, whoa!', 0.9],
  'nav.scare.b': ['Tree! TREE!', 1],
  'nav.scare.c': ['Watch the tree!', 0.9],
  'nav.scare.d': ['That was close!', 0.7],
  'nav.hit.a': ['Ow!', 0.7],
  'nav.hit.b': ['What are you DOING?', 0.9],
  'nav.hit.c': ['That was a tree!', 0.85],
  'nav.hit.d': ['Mind the car!', 0.8],
  'nav.wreck.a': ['Ow.', 0.1],
  'nav.wreck.b': ['You found a tree.', 0.1],
  'nav.wreck.c': ["We're fine. Are we fine?", 0.2],
  'nav.wreck.d': ["I'm walking home.", 0.1],
  'nav.wreck.e': ['Well. That was a tree.', 0.1],
  'nav.told.L': ['I said LEFT!', 0.8],
  'nav.told.R': ['I said RIGHT!', 0.8],
  'nav.told.L.b': ['LEFT, I said!', 0.8],
  'nav.told.R.b': ['RIGHT, I said!', 0.8],
  'nav.off.a': ["That's not the road!", 0.85],
  'nav.off.b': ['Road! Get back on the road!', 0.85],
  'nav.off.c': ["We're in the trees! We're in the TREES!", 1],
  'nav.wrongway': ['Wrong way! Turn around!', 0.8],
  'nav.road.L.a': ["The road's on your left!", 0.75],
  'nav.road.R.a': ["The road's on your right!", 0.75],
  'nav.road.L.b': ["Left! The road's LEFT!", 0.85],
  'nav.road.R.b': ["Right! The road's RIGHT!", 0.85],
  'nav.road.on.a': ["That's it! Straight on!", 0.7],
  'nav.stuck.a': ['Reverse! Back it up!', 0.6],
  'nav.stuck.b': ['Why have we stopped?', 0.4],
  'nav.stuck.c': ['Forwards! Try forwards!', 0.65],
  'nav.off.desert.a': ["That's just sand! The road's back there!", 0.85],
  'nav.off.corn.a': ["That's not a road! That's dinner!", 0.9],
  'nav.off.corn.b': ["We're in the corn! Go back!", 0.95],
  'nav.edge.a': ['The edge! THE EDGE!', 1],
  'nav.edge.b': ["That's the sea! That's the SEA!", 1],
  'nav.wall.a': ['The wall! THE WALL!', 1],
  'nav.wreck.snow.a': ["Leave me here. I'm warm now.", 0.1],
  'nav.wreck.desert.a': ['A whole desert. And you hit that.', 0.15],
  'nav.wreck.desert.b': ["Somebody will find us. In a thousand years.", 0.1],
  'nav.wreck.coast.a': ['That wall was there before you were.', 0.15],
  'nav.wreck.night.a': ['I heard that tree. I never saw it.', 0.1],
  'nav.fall.a': ['Well. We found the beach.', 0.1],
  'nav.fall.b': ['Nice view, on the way down.', 0.15],
  'nav.fall.c': ['The map is flat. I should have said.', 0.1],
  'nav.nowhere.a': ['There is no road here. I checked.', 0.1],
  'nav.nowhere.corn.a': ['We live in the corn now.', 0.1],
  'nav.wedged.a': ["I could get out and push. I won't.", 0.1],
  'nav.wedged.b': ['Next time I bring a book.', 0.1],
  'nav.good.a': ['Lovely!', 0.4],
  'nav.good.b': ['Beautiful! Keep going!', 0.5],
  'nav.good.c': ['Yes! YES!', 0.7],
  'nav.good.d': ['That was actually good.', 0.2],
  'nav.air.a': ["We're flying!", 0.8],

  // ---- thinking out loud, when the road leaves time for it ----
  'nav.chat.a': ['Whose car is this, by the way?', 0.2],
  'nav.chat.forest.a': ['Smells of pine. And brakes.', 0.2],
  'nav.chat.forest.b': ['Some of these trees have paint on them.', 0.25],
  'nav.chat.snow.a': ["I can't feel my feet. Is that normal?", 0.2],
  'nav.chat.snow.b': ['Not the brakes. Anything but the brakes.', 0.3],
  'nav.lake.a': ["This is a lake. Don't think about it.", 0.35],
  'nav.chat.desert.a': ['That cactus waved at me.', 0.2],
  'nav.chat.desert.b': ['Did you bring any water? Me neither.', 0.2],
  'nav.chat.coast.a': ["Don't look down. I looked down.", 0.45],
  'nav.chat.coast.b': ['People come here on holiday. To relax.', 0.25],
  'nav.chat.night.a': ['Something looked at us. It had eyes.', 0.4],
  'nav.chat.night.b': ['Are the lights on? Are they ON?', 0.5],
  'nav.chat.corn.a': ['I know that corn. That is the same corn.', 0.35],
  'nav.chat.corn.b': ["Don't stop. The corn can tell.", 0.25],

  // ---- start and finish ----
  'nav.hello.snow.a': ["There's a road under this. The map says so.", 0.1],
  'nav.hello.desert.a': ['Long way to the next tree. You should be fine.', 0.1],
  'nav.hello.coast.a': ["There's no guardrail. I checked twice.", 0.1],
  'nav.hello.night.a': ["I can see the map. That's all I can see.", 0.1],
  'nav.hello.corn.a': ['Easy. Turn at the corn. Then turn at the corn.', 0.1],
  'nav.finish.snow.a': ["We made it! I can't feel my face!", 0.85],
  'nav.finish.desert.a': ['Finish! And nobody here to see it!', 0.8],
  'nav.finish.coast.a': ['Finish! Who wants ice cream?', 0.8],
  'nav.finish.night.a': ['Is it over? I had my eyes shut.', 0.4],
  'nav.finish.corn.a': ["We're out! I can see things that aren't corn!", 0.9],
  'nav.hello.a': ["Okay. I've got the map. Don't hit anything.", 0.1],
  'nav.hello.b': ['Belts on. Ready when you are.', 0.1],
  'nav.hello.c': ['Listen to me, and we live.', 0.1],
  'nav.again.a': ['Same again. Fewer trees.', 0.1],
  'nav.again.b': ["So. Let's pretend that didn't happen.", 0.1],
  'nav.again.c': ['Okay. This time, listen.', 0.2],
  'nav.go.a': ['Go, go, go!', 0.8],
  'nav.go.b': ['Go! Floor it!', 0.8],
  'nav.finish.a': ['We made it! WE MADE IT!', 0.95],
  'nav.finish.b': ["Finish! We're alive!", 0.9],
  'nav.finish.c': ['Told you I could read a map!', 0.6],
  'nav.best': ["That's a new best! NEW BEST!", 0.95],
};

/** @type {Record<string, [string, number, string?]>} */
export const DRIVER = {
  // ---- heard you ----
  'drv.ack.L.a': ['Left!', 0.4],
  'drv.ack.L.b': ['Left, okay!', 0.4],
  'drv.ack.L.c': ['Going left!', 0.45],
  'drv.ack.R.a': ['Right!', 0.4],
  'drv.ack.R.b': ['Right, okay!', 0.4],
  'drv.ack.R.c': ['Going right!', 0.45],
  'drv.ack.L3.a': ['LEFT! Okay, okay!', 0.8],
  'drv.ack.R3.a': ['RIGHT! Okay, okay!', 0.8],
  'drv.ack.soft.a': ['Soft. Got it.', 0.35],
  'drv.ack.uturn.a': ['U-turn! Hold on!', 0.75],
  'drv.ack.uturn.b': ['U-turn? Okay, U-turn!', 0.7],
  'drv.ack.keep.a': ['Moving over!', 0.55],
  'drv.ack.brake.a': ['Braking!', 0.6],
  'drv.ack.brake.b': ['Okay, slowing!', 0.5],
  'drv.ack.go.a': ['Flat out!', 0.7],
  'drv.ack.go.b': ['Hold on!', 0.65],
  'drv.ack.any.a': ['Got it!', 0.4],
  'drv.ack.any.b': ['Yep!', 0.35],

  // ---- needs you ----
  'drv.ask.a': ['Which way?', 0.8],
  'drv.ask.b': ['Left or right?', 0.8],
  'drv.ask.c': ['Talk to me!', 0.7],
  'drv.ask.d': ["What's next?", 0.6],
  'drv.ask.e': ['Hello? Directions!', 0.75],
  'drv.ask.f': ['Say something!', 0.8],
  'drv.blind.a': ["I can't see!", 0.85],
  'drv.blind.b': ["I can't see ANYTHING!", 0.95],
  'drv.blind.c': ['Wipers! WIPERS!', 0.9],
  'drv.blind.d': ['Mud! Wipe it! Wipe it!', 0.9],
  'drv.blind.e': ["I'm driving blind here!", 0.85],
  'drv.blind.snow.a': ["It's white! It's all WHITE!", 0.95],
  'drv.blind.dust.a': ['Dust! Wipe it! Wipe it!', 0.85],
  'drv.blind.rain.a': ['Water! Wipers! WIPERS!', 0.95],
  'drv.blind.gulls.a': ['That bird did that on PURPOSE!', 0.95],
  'drv.fork.a': ['Two roads! Which one?', 0.85],
  'drv.clear.a': ["Oh! There's the road!", 0.6],
  'drv.clear.b': ['Better! I can see!', 0.6],
  'drv.door.a': ['Door! Your door!', 0.8],
  'drv.door.b': ['Shut the door!', 0.8],
  'drv.door.c': ['Were you born in a barn?', 0.7],
  'drv.map.a': ['Pick up the map!', 0.8],
  'drv.map.b': ['Did you drop the map?', 0.8],
  'drv.map.c': ["Where's the tablet?", 0.75],
  'drv.lost.a': ['Did the map just fall OUT?', 0.9],

  // ---- opinions about your navigating ----
  'drv.good.a': ['Nice call!', 0.45],
  'drv.good.b': ['Yes! Good!', 0.5],
  'drv.good.c': ["We're flying!", 0.7],
  'drv.late.a': ['Bit EARLIER next time!', 0.7],
  'drv.late.b': ['That was late!', 0.7],
  'drv.notL.a': ['That was NOT left!', 0.85],
  'drv.notR.a': ['That was NOT right!', 0.85],
  'drv.saidL.a': ['You said left! You SAID left!', 0.9],
  'drv.saidR.a': ['You said right! You SAID right!', 0.9],

  // ---- reactions ----
  'drv.scare.a': ['Whoa, whoa, whoa!', 0.9],
  'drv.scare.b': ['No, no, no, no, no!', 0.95],
  'drv.scare.c': ['TREE!', 1],
  'drv.hit.a': ['Sorry!', 0.6],
  'drv.hit.b': ["It's fine! It's fine!", 0.7],
  'drv.hit.c': ['That was already broken!', 0.6],
  'drv.wreck.a': ['I found a tree.', 0.1],
  'drv.wreck.b': ['Who put that there?', 0.2],
  'drv.wreck.c': ["That one's on me.", 0.1],
  'drv.wreck.d': ["That one's on you.", 0.15],
  'drv.wreck.e': ['You said NOTHING!', 0.8],
  'drv.fall.a': ['I found the sea.', 0.1],
  'drv.fall.b': ['There was more road in my head.', 0.15],
  'drv.off.corn.a': ["I'm driving on CORN!", 0.9],
  'drv.off.a': ['Grass! Grass!', 0.8],
  'drv.off.b': ["This isn't the road!", 0.8],
  'drv.stuck.a': ['Hang on, reversing!', 0.5],
  'drv.stuck.b': ['Backing up!', 0.45],
  'drv.air.a': ['Woohoo!', 0.9, 'Woo hoo!'],

  // ---- start and finish ----
  'drv.hello.snow.a': ['Snow is just slow gravel. How hard can it be?', 0.15],
  'drv.hello.desert.a': ['Wake me when there is a corner.', 0.1],
  'drv.hello.coast.a': ['The brakes are fine. I think they are fine.', 0.15],
  'drv.hello.night.a': ["I can't see a thing. So, normal.", 0.1],
  'drv.hello.corn.a': ['Which corn do I follow?', 0.15],
  'drv.hello.a': ["You've got the map. Just shout.", 0.1],
  'drv.hello.b': ["Tell me where to go and I'll go there. Fast.", 0.15],
  'drv.hello.c': ["I can't see the map from here. So, talk.", 0.1],
  'drv.again.a': ['Again? Again.', 0.1],
  'drv.again.b': ['Okay. Louder this time.', 0.15],
  'drv.again.c': ['New plan. Same plan. Go.', 0.15],
  'drv.go.a': ['Here we go!', 0.7],
  'drv.finish.a': ['YES! We made it!', 0.95],
  'drv.finish.b': ['Never in doubt!', 0.7],
  'drv.finish.c': ['Again! Go again!', 0.75],
  'drv.best': ['New best! NEW BEST!', 0.95],
};

/** You, shouting from the navigator's seat, when you call with the keys instead of the microphone. */
/** @type {Record<string, [string, number, string?]>} */
export const YOU = {
  'you.L1.a': ['Soft left!', 0.45],
  'you.L1.b': ['Soft left.', 0.4],
  'you.L2.a': ['Left!', 0.7],
  'you.L2.b': ['Left!', 0.75],
  'you.L3.a': ['HARD LEFT!', 1],
  'you.L3.b': ['Hard LEFT!', 0.95],
  'you.LH.a': ['U-turn LEFT!', 0.95],
  'you.LH.b': ['U-turn! LEFT!', 0.95],
  'you.keep.L': ['Keep left!', 0.65],
  'you.R1.a': ['Soft right!', 0.45],
  'you.R1.b': ['Soft right.', 0.4],
  'you.R2.a': ['Right!', 0.7],
  'you.R2.b': ['Right!', 0.75],
  'you.R3.a': ['HARD RIGHT!', 1],
  'you.R3.b': ['Hard RIGHT!', 0.95],
  'you.RH.a': ['U-turn RIGHT!', 0.95],
  'you.RH.b': ['U-turn! RIGHT!', 0.95],
  'you.keep.R': ['Keep right!', 0.65],
  'you.straight.a': ['Straight!', 0.55],
  'you.straight.b': ['Straight on!', 0.55],
  'you.go.a': ['Go, go, go!', 0.75],
  'you.go.b': ['Flat out!', 0.7],
  'you.brake.a': ['Brake!', 0.7],
  'you.brake.b': ['Slow down!', 0.65],
  'you.brake2.a': ['Brake! BRAKE!', 1],
  'you.mud.a': ['Mud!', 0.7],
  'you.mud.snow': ['Snow!', 0.75],
  'you.mud.dust': ['Sand!', 0.75],
  'you.mud.rain': ['Water!', 0.75],
  'you.mud.gulls': ['Seagulls!', 0.8],
  'you.mud.husks': ['Straw!', 0.75],
  'you.jump.a': ['Jump!', 0.7],
};

export const LINES = { ...NAV, ...DRIVER, ...YOU };

/** Measured clip lengths (seconds) are loaded over these guesses once voices.json exists. */
const durations = new Map();
export function setDurations(map) {
  for (const id in map) durations.set(id, map[id]);
}
export function durationOf(id) {
  const d = durations.get(id);
  if (d !== undefined) return d;
  const l = LINES[id];
  if (!l) return 0.8;
  const words = l[0].split(/\s+/).length;
  return 0.25 + words * 0.24;
}

/** Once there are recordings, a line without one would stick out: offer only those that have one. @param {string[]} ids @returns {string[]} may be empty */
export const recorded = (ids) => (durations.size ? ids.filter((id) => durations.has(id)) : ids);

const variants = new Map();
for (const id in LINES) {
  const m = id.match(/^(.*)\.([a-z])$/);
  const base = m ? m[1] : id;
  if (!variants.has(base)) variants.set(base, []);
  variants.get(base).push(id);
}

/** Lines about trees, mud, grass, gulls and the sea sound silly where there are none. id -> does it fit here? */
const wooded = (place) => ['forest', 'snow', 'night'].includes(place.id), seaside = (place) => !!place.water, gulls = (place) => place.glass === 'gulls';
const FITS = {
  'nav.gulls.a': gulls, 'nav.gulls.b': gulls, 'nav.edge.b': seaside, 'nav.fall.a': seaside, 'drv.fall.a': seaside,
  'nav.scare.b': wooded, 'nav.scare.c': wooded, 'nav.off.c': wooded, 'nav.hit.c': wooded, 'nav.again.a': wooded, 'nav.wreck.b': wooded, 'nav.wreck.e': wooded,
  'drv.scare.c': wooded, 'drv.wreck.a': wooded, 'drv.blind.d': (place) => place.glass === 'mud', 'drv.off.a': (place) => ['forest', 'night', 'coast'].includes(place.id),
};
/** Is this one of the lines that belong to one country only? Its name comes after the name of the line: 'nav.gulls.a' is about gulls, not about 'nav' where there are gulls. */
export const isLocal = (id) => /^[^.]+\.[^.]+.*\.(?:forest|snow|desert|coast|night|corn|dust|rain|gulls|husks)\.[a-z]$/.test(id);
/**
 * All the ways to say `base` in this country: those that fit anywhere, and its own.
 * A warning names the thing, so where the thing has a name the others are out.
 * @param {string} base @param {import('../types').Place} place @returns {string[]}
 */
export function local(base, place) {
  const any = variants.get(base) ?? (LINES[base] ? [base] : []), own = [...new Set([place.id, place.glass])].flatMap((name) => variants.get(`${base}.${name}`) ?? []);
  if ((base === 'nav.mud' || base === 'nav.splash') && own.length) return own;
  return [...any.filter((id) => !FITS[id] || FITS[id](place)), ...own];
}

const lastPick = new Map();
/**
 * Choose a variant of a line without repeating the previous one.
 * @param {string} base e.g. 'nav.turn.L2'
 * @param {import('../core/math.js').Rng} rng
 */
export function pick(base, rng) {
  if (!variants.has(base)) return LINES[base] ? base : null;
  const v = recorded(variants.get(base));
  if (v.length < 2) return v[0] ?? null;
  let id = rng.pick(v);
  if (id === lastPick.get(base)) id = v[(v.indexOf(id) + 1 + rng.int(v.length - 1)) % v.length];
  lastPick.set(base, id);
  return id;
}

/**
 * Build an utterance.
 * @param {string} base line id, with or without the variant letter
 * @param {number} priority
 * @param {import('../core/math.js').Rng} rng
 * @returns {import('../types').Utterance | null}
 */
export function say(base, priority, rng) {
  const id = pick(base, rng);
  return id ? exactly(id, priority) : null;
}

/** An utterance of precisely this line, for a speaker who has chosen the variant himself. @param {string} id @param {number} priority @returns {import('../types').Utterance | null} */
export function exactly(id, priority) {
  const l = LINES[id];
  return l ? { id, who: id.startsWith('drv') ? 'driver' : 'nav', text: l[0], priority, heat: l[1], duration: durationOf(id) } : null;
}
