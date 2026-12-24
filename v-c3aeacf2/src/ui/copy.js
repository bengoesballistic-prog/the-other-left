// The words on the unit. Short, dry, plain. If a line needs explaining, it is the wrong line.

/** Who does what, by seat. The AI is a he. A friend is a "they": nobody asked. */
export const SEATS = {
  driver: {
    name: 'DRIVER', job: 'keeps it off the trees',
    you: { ai: 'You have the wheel. He has the map. Do what he shouts.', friend: 'You have the wheel. They have the map. Do what they shout.' },
  },
  navigator: {
    name: 'NAVIGATOR', job: 'knows where they are',
    you: { ai: 'You have the map. He has the wheel. Shout early.', friend: 'You have the map. They have the wheel. Shout early.' },
  },
};

/** The AI takes the other seat, so his CV depends on yours. Keyed by the AI's seat, then by skill. */
export const SKILLS = {
  navigator: {
    rookie: 'First day. Left and right are still settling in.',
    mate: 'Your mate. Right most of the time. Left, sometimes.',
    works: 'Works team. Early, loud and annoyingly correct.',
  },
  driver: {
    rookie: 'Passed his test on Tuesday. Say everything twice.',
    mate: 'Quick enough. Listens, eventually.',
    works: 'Works driver. Very fast. Believes anything you say.',
  },
};

/** The microphone line on the menu, by what the recogniser is up to. 'waiting' is switched on but not started yet. */
export const MIC_LINES = {
  off: 'Keys only. Turn it on and shout instead.',
  waiting: 'Shout SOFT LEFT, HARD RIGHT, U-TURN LEFT. Keys work too.',
  asking: 'The browser wants a word. Say yes.',
  loading: 'Cleaning its ears. One moment.',
  listening: 'Listening. Say HARD LEFT to try it. Headphones help.',
  blocked: 'Not today. The keys still work.',
  unsupported: "This browser can't hear you. The keys still work.",
};

/** Under the big word. By kind of wreck ('thing': solid, but not a tree), then by your seat and who was in the other one. Nobody knows what a friend really said. */
export const WRECK_LINES = {
  tree: {
    any: ['The tree is fine.', 'It was there the whole time.', 'That tree had right of way.', 'Eighty years old, that tree. Never moved once.', 'Bark: 1. Bonnet: 0.', 'You are both wearing the windscreen.'],
    driver: { ai: ['He did mention it.', 'Left. The other left.', 'You were told. Loudly.'], friend: ['Left. The other left.', 'Ask your friend what that was.', 'You two heard different things.', 'Somebody said left. Somebody went right.'] },
    navigator: { ai: ['You had the map.', 'You could have said something.', 'He went exactly where you said.'], friend: ['You had the map.', 'Say sorry first. It works better.', 'They will say you said left.', 'Your friend would like a word.'] },
  },
  thing: {
    any: ['It was there the whole time.', 'It had right of way.', 'It never moved once.', 'There was only one of those for miles.', 'You are both wearing the windscreen.', 'Not a tree, for once.'],
    driver: { ai: ['He did mention it.', 'You were told. Loudly.'], friend: ['Left. The other left.', 'You two heard different things.', 'Somebody said left. Somebody went right.'] },
    navigator: { ai: ['You had the map.', 'You could have said something.', 'He went exactly where you said.'], friend: ['You had the map.', 'Say sorry first. It works better.', 'They will say you said left.'] },
  },
  fall: {
    any: ['The view was lovely.', 'Long way down. Short conversation.', 'There was never going to be a guardrail.', 'Nothing to hit out there. Then the ground.', 'Flat out. Then flat.'],
    driver: { ai: ['He did mention the edge.', 'Left. The side with the road on it.'], friend: ['You had plenty of time to say sorry.', 'Your friend held on to the map the whole way.'] },
    navigator: { ai: ['You had the map. It had an edge.', 'He went exactly where you said.'], friend: ['You had the map. It had an edge.', 'At least you went together.'] },
  },
  sea: {
    any: ['The wipers are no help with this.', 'The sea was always going to win.', 'Down there the radio is still playing.', 'The boats were moored. You were not.', 'The seagulls saw everything.'],
    driver: { ai: ['He did mention the edge.', 'Left. The side with the road on it.'], friend: ['Your friend held on to the map the whole way down.', 'You had plenty of time to say sorry.'] },
    navigator: { ai: ['The map is waterproof. Nothing else is.', 'He went exactly where you said.'], friend: ['The map is waterproof. Nothing else is.', 'At least you went together.'] },
  },
  stuck: {
    any: ['All four wheels are trying. None of them can.', 'A tractor has been sent for.', 'Further than anybody expected. No further, though.', 'It is not going forward. It is not going back.'],
    driver: { ai: ['He says he could get out and push. He is not getting out.'], friend: ['One of you gets out and pushes. Discuss.'] },
    navigator: { ai: ['He says it only needs a push. He is looking at you.'], friend: ['One of you gets out and pushes. Discuss.'] },
  },
  roll: {
    any: ['Wheels go underneath.', 'The sky was down for a second.', 'It looked fine until it was upside down.', 'Technically still a car.'],
    driver: { ai: ['Less wheel. Less everything.'], friend: ['Less wheel. Less everything.', 'Your friend has the map the right way up. The only one.'] },
    navigator: { ai: ['He says that was on purpose.'], friend: ['They will say that was on purpose.'] },
  },
  lost: {
    any: ['The road is back there somewhere.', 'You live here now.', 'Nobody has ever driven here before.', 'Lovely spot, though.'],
    driver: { ai: ['He stopped talking a while ago.'], friend: ['You were both so sure.'] },
    navigator: { ai: ['The map is no help with this bit.'], friend: ['The map is no help with this bit.', 'Now would be the time to own up.'] },
  },
};

/** When the clock stops and it is not a best. */
export const FINISH_LINES = {
  first: 'First one on the board.',
  slower: ['Alive, though.', 'Slower. Fewer dents.', 'The car says thank you.', 'You both remember it differently.'],
  best: ['Nobody died. New record.', 'Write that one down.', 'Quicker, and still on four wheels.'],
  friend: ['Still friends, then.', 'And you are still talking.'],     // with a real one, any time but the first
};

/** What the keys do, by seat: which keys, and what for. @type {Record<import('../types').Role, [string[], string][]>} */
export const CONTROLS = {
  driver: [
    [['W', 'S'], 'throttle / brake'],
    [['A', 'D'], 'steer'],
    [['SPACE'], 'handbrake'],
    [['MOUSE'], 'look around'],
  ],
  navigator: [
    [['MOUSE'], 'look around'],
    [['E'], 'grab / drop the tablet'],
    [['HOLD E'], 'wipers. Drop the tablet first'],
    [['LMB', 'LOOK'], 'grab the open door, slam it shut'],
  ],
};

/** The language, softest corner first: [words, what it means, how many taps]. */
export const CORNERS = /** @type {[string, string][]} */ ([
  ['soft left', 'barely a bend'],
  ['left', 'a proper corner'],
  ['HARD LEFT', 'brake!'],
  ['U-TURN LEFT', 'nearly stop'],
]);
/** What M means, by what lies on the road there (Place.glass). The word is also what the microphone listens for, besides "mud". */
export const DIRT = { mud: 'mud', snow: 'snow', dust: 'sand', rain: 'water', gulls: 'seagulls', husks: 'straw' };
/** Everything else he understands, by key. MUD stands for the local word. */
export const OTHER_CALLS = /** @type {[string[], string][]} */ ([
  [['D'], 'the same, right'],
  [['W'], 'straight / go'],
  [['S'], 'brake'],
  [['M', 'J'], 'MUD / jump'],
  [['Z', 'C'], 'keep left / right'],
  [['1', '-', '9'], 'or dial it: U-turn left to U-turn right'],
]);

// ---------------------------------------------------------------- playing with a friend

/** The line in the menu about how you two will hear each other. */
export const TALK_LINES = { ai: 'Turn the sound up. He only shouts.', friend: 'You have to talk. Microphones, or a phone on the dash.' };

/**
 * The FRIEND page, by what it is doing: a headline and what to do about it. `late` replaces the line when that has gone
 * on for a while. Where it depends on how the two computers reach each other, it is by kind of link; `any` is the rest,
 * `owner` is for whoever made the page, and `http` for a page that browsers do not trust with this.
 * @type {Record<string, { head: string, line: string | Record<string, string>, late?: Record<string, string> }>}
 */
export const MEETING = {
  connecting: { head: 'LOOKING FOR A SIGNAL', line: 'This unit has never had one. Give it a moment.', late: { any: 'Still nothing. Is this computer online?' } },
  waiting: {
    head: 'NOBODY THERE YET', line: 'Stay on this page. It connects by itself.',
    late: { claude: 'Still nobody? They have to be invited by name, signed in, and on this page too.', tab: 'Still nobody? The other tab has to press START too.', any: 'Still nobody? Ask them to read you their screen.' },
  },
  joining: { head: 'SOMEBODY IS THERE', line: 'Shaking hands.', late: { any: 'They are slow. Ask them to keep this page in front.' } },
  /** you typed or followed a code */
  calling: { head: 'CALLING', line: 'One moment.', late: { any: 'No answer. Check the code with your friend, and that they are still on this page.' } },
  unavailable: {
    head: 'NOT FROM HERE',
    line: {
      claude: 'A link alone is not enough. You have to be signed in, and invited by name. Ask whoever sent you here, then open it again.',
      owner: 'claude.ai does not connect anybody on this page right now. Reload it, or try again in a minute.',
      http: 'Browsers only connect people on pages that start with https://, and this one does not. Put the s in, or find it somewhere that has one.',
      any: 'This browser will not talk to other computers. Open the page in Chrome, Edge, Firefox or Safari, and switch off what blocks WebRTC.',
    },
  },
  network: {
    head: 'NO WAY THROUGH',
    line: { claude: 'claude.ai does not answer. Check that you are online. It connects by itself as soon as you are.', any: 'Check that you are online, then try again. Offices, schools and hotels like to block this. A phone hotspot gets round them.' },
  },
  /** the meeting place works, your friend is there, and still the two computers cannot talk to each other */
  wall: { head: 'SO CLOSE', line: 'You have found each other, but your two networks will not let you talk. One of you: another Wi-Fi, or a phone hotspot. Then try again.' },
  version: { head: 'ONE OF YOU HAS AN OLD PAGE', line: 'Nobody knows which. Reload this one, and have your friend reload theirs.' },
  busy: {
    head: 'THAT CAR IS FULL',
    line: { claude: 'Everybody else here is in a car already. Stay on this page: whoever comes next is yours.', any: 'Two people are in it already. Check the code with your friend, or start a car of your own.' },
  },
  left: {
    head: 'YOUR FRIEND GOT OUT',
    line: { claude: 'Or their page is starting over: switching on the microphone can do that. This one waits for them.', any: 'They went back to the menu or closed the page. This one waits for them.' },
  },
  lost: { head: 'YOU LOST EACH OTHER', line: "The line went dead. This page tries again in a moment, and so does your friend's." },
};

/** Both wanted the same seat, and yours was the later wish. By the seat you did not get. */
export const SECOND_CHOICE = { driver: 'You both wanted the wheel. They were quicker.', navigator: 'You both wanted the map. They were quicker.' };

/** The voice line between you two. `short` is for the card in the car, `claude` for claude.ai, where a yes reloads the page. */
export const VOICE_LINES = {
  off: { line: "They can't hear you yet. Both of you switch this on.", short: "They can't hear you.", press: 'TURN ON' },
  asking: { line: 'The browser wants a word. Say yes.', claude: 'Say yes. If the page starts over, it comes back here by itself.', short: 'The browser asks. Say yes.', press: 'ASKING' },
  on: { line: 'They can hear you. Say hello. Headphones help.', short: 'They can hear you.', press: 'TURN OFF' },
  blocked: { line: 'The browser said no. Ring each other up, phone on speaker. Works just as well.', short: 'No microphone. Ring them up.', press: 'TRY AGAIN' },
  unsupported: { line: 'No microphone here. Ring each other up, phone on speaker. Works just as well.', short: 'No microphone. Ring them up.', press: '' },
};

/** How good the connection is: up to so many ms one way, bars out of five, a word, and what it means in the car. */
export const SIGNAL = /** @type {[number, number, string, string][]} */ ([
  [90, 5, 'STRONG', 'Like sitting next to each other.'],
  [170, 4, 'GOOD', 'Neither of you will notice.'],
  [300, 3, 'LATE', 'Shout a little earlier.'],
  [Infinity, 2, 'SLOW', 'Shout a lot earlier.'],
]);
export const WEAK_SIGNAL = /** @type {[number, number, string, string]} */ ([0, 1, 'BREAKING UP', 'One of you, move closer to the router.']);

/** On the glass while driving, by what is wrong and then by your seat. */
export const MATE_LINES = {
  weak: { driver: ['BAD LINE', 'You are on your own. Slow down.'], navigator: ['BAD LINE', 'The picture has stopped. The car has not.'] },
  busy: { driver: ['HOLD ON', "Your friend's computer is busy. It will be back."], navigator: ['HOLD ON', "Your friend's computer is busy, so the car waits too."] },
  away: { driver: ['NOT LOOKING', 'Your friend is in another window.'], navigator: ['NOT LOOKING', 'Your friend is in another window.'] },
  gone: { driver: ['GONE', 'You have lost your friend. The AI has the map now.'], navigator: ['GONE', 'You have lost your friend. The AI has the wheel now.'] },
};
