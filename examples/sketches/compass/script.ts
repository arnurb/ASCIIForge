/**
 * The story of Liar's Compass in the story kit's script format.
 *
 * A short visual novel about the ideas in Harry G. Frankfurt's essay
 * "On Bullshit" (1986; book edition, Princeton University Press, 2005). The
 * characters, town and examples are original; the essay's arguments are
 * paraphrased, with one short attributed quotation.
 */
export const SCRIPT = `
== start
@page row
@panel title
@cue music intro
> A visual novel about lies, honesty and the third thing.
> Ideas from Harry G. Frankfurt's essay On Bullshit. Characters, town and examples are made up.
-> newsroom

== newsroom
@page wide
@panel newsroom | The Humbug Hollow Lamp. 11:40 PM. Deadline: 2 AM.
@panel slips | Founders' Day was today.
@panel bins
VERA (neutral): Okay. Every claim anyone made at the festival is in this box.
VERA (neutral): Tomorrow's front page has a "Claim Check." Two bins: TRUE and LIE.
@cue music desk
ERNESTINE (wry): Two bins. How tidy.
VERA (puzzled): Ernestine? I thought you'd gone home.
ERNESTINE (neutral): Copy chiefs don't go home. We get filed.
ERNESTINE (neutral): Before you sort a single slip, tell me. What goes in the LIE bin?
* Anything false.
* Anything said to fool people. {asked_intent = 1}
[!asked_intent] ERNESTINE (stern): Then the weatherman who promised sun goes in with the con men. Being wrong isn't lying.
[asked_intent] ERNESTINE (smile): Closer. A liar says what they believe is false, to make you believe it.
ERNESTINE (neutral): And there's a third kind of claim your bins can't hold.
VERA (puzzled): A third kind?
ERNESTINE (wry): The kind this town produced by the truckload today.
-> book

== book
@page row
@panel book
@panel oda_desk
ERNESTINE (neutral): In 1986 a philosopher named Harry Frankfurt wrote an essay with a rude title. It became a little book in 2005.
ERNESTINE (neutral): He starts by pointing out that there's a huge amount of it around, everybody knows it, and almost nobody had tried to say what it is.
VERA (happy): You're going to make me say the word.
ERNESTINE (wry): I'm going to make you understand the word. Saying it is optional.
* What did he think it was?
* Isn't it just a stronger word for lying?
ERNESTINE (neutral): Let's get there the way he did. He starts with a cousin of it: humbug.
-> humbug

== humbug
@page wide
@panel podium | This afternoon, the Founders' Day speech.
@panel crowd
@panel flags
> The councilman at the podium: "Our founders, those fearless souls, carved this town from the wilderness with nothing but faith in their hearts!"
ERNESTINE (neutral): Another philosopher, Max Black, described humbug before Frankfurt did.
ERNESTINE (neutral): Roughly: a deceptive misrepresentation, short of lying, especially by pretentious word or deed, of the speaker's own thoughts, feelings or attitudes.
VERA (puzzled): So the councilman is humbugging about... the founders?
ERNESTINE (wry): Is he trying to make anyone believe something about 1826?
* Yes, that the founders were fearless.
* No. He doesn't care what we think about the founders. {got_it = 1}
[got_it] ERNESTINE (smile): Right. Frankfurt says the same about a speaker like this.
[!got_it] ERNESTINE (neutral): Frankfurt thinks not. Nobody in the crowd will update their history from it, and he knows that.
ERNESTINE (neutral): What he wants you to believe is something about him. That he's a patriot. A man who feels deeply about Humbug Hollow.
ERNESTINE (neutral): That's the misrepresentation: of himself, not of history. And he never says a false sentence about himself, so it's short of lying.
VERA (aha): The speech isn't about the subject. It's about the speaker.
ERNESTINE (smile): Hold on to that. Bullshit is close to humbug, but Frankfurt wanted something sharper.
-> craft

== craft
@page row
@panel builder | In the elder days of Art, / Builders wrought with greatest care / Each minute and unseen part; / For the Gods see everywhere.
@panel shoddy
ERNESTINE (neutral): Those lines are Longfellow's, from 1849. Frankfurt quotes them because the old builder is the opposite of the thing he's after.
ERNESTINE (neutral): The builder takes care with parts nobody will ever see. Bull, as a word, suggests the reverse: something produced without care. Sloppy, made to fill space.
VERA (neutral): So bullshit is careless talk.
ERNESTINE (wry): Is it? Look out the window.
@page row
@panel billboard
ERNESTINE (neutral): A team spent a month on that billboard. Every word focus-grouped. Fonts argued over.
VERA (puzzled): That's not careless at all.
ERNESTINE (neutral): Frankfurt notices this too. Advertising and public relations can be crafted with enormous care and still be pure bullshit.
ERNESTINE (stern): So the carelessness isn't about effort. It's about one thing only: whether what's said is true. That's what the maker doesn't care about.
-> dog

== dog
@page row
@panel ward | A hospital in Cambridge, England, in the 1930s.
@panel dog
ERNESTINE (neutral): Frankfurt tells a story about Ludwig Wittgenstein and his friend Fania Pascal.
ERNESTINE (neutral): She'd had her tonsils out and felt sorry for herself. When he visited, she croaked that she felt like a dog that had just been run over.
ERNESTINE (wry): He was disgusted. As she remembered it, he said: you don't know what a run-over dog feels like.
* That's a bit harsh. She was just sick.
* He had a point, technically.
ERNESTINE (smile): Both. Taken literally, his reaction looks absurd. Frankfurt treats it as a puzzle worth solving.
ERNESTINE (neutral): But look at what the complaint is. She wasn't lying. She did feel awful, and she wasn't trying to deceive him about that.
ERNESTINE (neutral): The problem, if there is one, is that she reached for a vivid comparison without any interest in whether it was accurate.
VERA (aha): Not false on purpose. Just not checked against anything.
ERNESTINE (smile): Unconnected to any concern with the truth. That's the core of it.
-> bullsession

== bullsession
@page row
@panel table | A bull session.
ERNESTINE (neutral): There's one innocent version. People in a dorm at 2 AM, trying out wild opinions just to see how they sound.
ERNESTINE (neutral): Frankfurt says everyone in a bull session knows the talk isn't fully committed. Nobody will be held to it tomorrow.
VERA (neutral): So it's fine because everyone knows it's play.
ERNESTINE (stern): Right. Bullshit is what happens when that kind of talk walks out of the dorm and pretends it means it.
-> compass

== compass
@page row
@panel compass | THE LIAR
@panel fog | THE BULLSHITTER
@cue music compass
ERNESTINE (neutral): Now the heart of it. Liar versus bullshitter.
ERNESTINE (neutral): A liar has a compass. To lie, they need to believe they know where the truth is, so they can point you away from it.
ERNESTINE (neutral): Their attention is on the truth the whole time. They're hiding one fact and inventing a substitute.
VERA (puzzled): And the bullshitter?
ERNESTINE (wry): Doesn't own a compass. Doesn't want one. Points wherever sounds good.
ERNESTINE (neutral): What they say might be true. It might be false. They didn't check, because that was never the point.
VERA (aha): So what does the bullshitter hide?
* That what they say is false.
* That they don't care whether it's true. {got_hide = 1}
[got_hide] ERNESTINE (smile): Exactly. The liar hides a fact. The bullshitter hides an attitude: their own indifference.
[!got_hide] ERNESTINE (neutral): That's the liar's secret. The bullshitter's secret is different: that they don't care whether it's true at all.
ERNESTINE (neutral): Both pretend to be telling you how things are. The liar is lying about the world. The bullshitter is misleading you about what they're up to.
VERA (happy): Then I need a third bin.
@page row
@panel bins3
ERNESTINE (smile): Now you're a desk. Let's sort.
-> round1

== round1
~ round = 1
@page row
@panel audit | Slip 1 of 8
> Councilman Ruddle, asked about the missing festival funds: "I never saw the audit." His signature is on page 3 of it.
* LIE {score += 1; ok = 1}
* BULLSHIT
* HONEST
[ok] ERNESTINE (smile): Lie. He knows what happened and he's steering you away from it.
[!ok] ERNESTINE (neutral): That one's a lie. He knows the truth (he signed it) and says the opposite to hide it. Compass in hand.
~ ok = 0
@page row
@panel billboard | Slip 2 of 8
> The billboard: "HUMBUG HOLLOW: America's friendliest town. Scientifically."
* LIE
* BULLSHIT {score += 1; ok = 1}
* HONEST
[ok] ERNESTINE (smile): Bullshit. Nobody measured anything. Nobody needed to.
[!ok] ERNESTINE (neutral): Bullshit. To lie, they'd need a belief about friendliness rankings. They have none. The word "scientifically" is there for the sound of it.
~ ok = 0
@page row
@panel rain | Slip 3 of 8
> The radio forecaster, at noon: "Storms by six. Bring an umbrella." It never rained.
* LIE
* BULLSHIT
* HONEST {score += 1; ok = 1}
[ok] ERNESTINE (smile): Honest, and wrong. She read the radar and said what she believed.
[!ok] ERNESTINE (neutral): Honest, just mistaken. She was tracking the truth and missed. False isn't the same as lying, and it isn't bullshit either.
~ ok = 0
@page row
@panel pie | Slip 4 of 8
> The boy at the pie stand: "Grandma's recipe!" He knows the pies came from the supermarket. His grandma is in Florida.
* LIE {score += 1; ok = 1}
* BULLSHIT
* HONEST
[ok] ERNESTINE (smile): A small, cheerful lie. He knows exactly where the pies came from.
[!ok] ERNESTINE (neutral): A lie. He knows the truth and says something else to make you believe it. Small, but a lie.
~ ok = 0
VERA (neutral): {score} out of 4. Okay. I think I'm getting it.
-> blather

== blather
@page row
@panel phone | 12:52 AM.
@cue ring
@cue music blather
VERA (puzzled): Who calls a newsroom at one in the morning?
BUSTER (grin): Vera! Pal! Buster Blather, Blather Communications. I hear you're writing up the festival.
BUSTER (grin): Let me give you a quote. Humbug Hollow's Founders' Day was the most attended, most beloved celebration in this region's history.
* Is that true?
* What were the attendance numbers? {asked_numbers = 1}
[!asked_numbers] BUSTER (smooth): True? Kid. It's a feeling. Ask anybody who was there. Electric.
[asked_numbers] BUSTER (smooth): Numbers! Love numbers. Huge. Record-adjacent. Massive energy, very strong turnout, all the signs.
VERA (puzzled): So you don't know.
BUSTER (grin): I know what people want to read. And so do you, if you think about it.
BUSTER (smooth): Gotta run. Print it big!
@cue hangup
@page row
@panel phone_down
ERNESTINE (wry): Notice something?
VERA (neutral): He wasn't lying. He'd have to know the attendance to lie about it.
ERNESTINE (smile): And he could have been right, by accident. It may even have been a record. He didn't care either way.
ERNESTINE (neutral): Frankfurt points out that bullshit needn't be false. What makes it bullshit is where the speaker's attention is, not whether the words happen to match the world.
ERNESTINE (neutral): That also makes the bullshitter freer than the liar. The liar has to fit a falsehood into a world of facts. The bullshitter can improvise, add color, invent the whole scene.
VERA (aha): Less a craftsman. More an artist.
ERNESTINE (wry): That's close to how Frankfurt puts it. Ready for the hard slips?
-> round2

== round2
~ round = 2
@page row
@panel crystal | Slip 5 of 8
> Madame Oriel's fortune booth: "You will come into money very soon." She tells everyone this. On the way home you found five dollars.
* LIE
* BULLSHIT {score += 1; ok = 1}
* HONEST
[ok] ERNESTINE (smile): Bullshit, even though it came true. She wasn't tracking your future in either direction.
[!ok] ERNESTINE (neutral): Bullshit that happened to come true. Being right by accident doesn't make it honest, because she never cared whether it would be.
~ ok = 0
@page row
@panel bridge | Slip 6 of 8
> Councilman Ruddle: "The new bridge will open by spring." He has never seen the schedule. As it happens, the crew is on track for April.
* LIE
* BULLSHIT {score += 1; ok = 1}
* HONEST
[ok] ERNESTINE (smile): Bullshit. Probably true, and still bullshit. He said it because it sounds good at a podium.
[!ok] ERNESTINE (neutral): Bullshit. True as it happens, but he had no idea and didn't try to find out. The truth wasn't his concern.
~ ok = 0
@page row
@panel tally | Slip 7 of 8
> Blather's intern, asked about attendance: "About four thousand. I counted the wristbands we handed out, but some people skipped the gate."
* LIE
* BULLSHIT
* HONEST {score += 1; ok = 1}
[ok] ERNESTINE (smile): Honest. She checked, gave a number and told you how it might be off. That's someone who cares.
[!ok] ERNESTINE (neutral): Honest. Look at the care: a method, a number and a warning about the error. That's what concern for the truth sounds like.
~ ok = 0
@page row
@panel podium | Slip 8 of 8
> Councilman Ruddle, closing the speech: "Like our founders, I would give everything for this town."
* LIE
* BULLSHIT {score += 1; ok = 1}
* HONEST
[ok] ERNESTINE (smile): Humbug, really, which is close kin to bullshit. He's selling an image of himself, not a fact.
[!ok] ERNESTINE (neutral): That's the humbug from earlier. He isn't reporting a fact. He's selling an image of himself, without caring whether it fits.
~ ok = 0
-> why

== why
@page row
@panel megaphone | Why is there so much of it?
ERNESTINE (neutral): Frankfurt's guess: bullshit shows up whenever someone has to talk about something they don't know much about.
ERNESTINE (neutral): And modern life demands that all the time. Everyone is expected to have an opinion on everything, from the economy to the bridge to the soul.
VERA (sad): I've done that. At dinner parties. Constantly.
ERNESTINE (wry): Everybody has. That's partly his point.
@page row
@panel mirror | The retreat to sincerity
ERNESTINE (neutral): There's a second cause he names. If people come to doubt we can ever know how things really are, they stop trying to be correct and try to be sincere instead: true to themselves.
VERA (puzzled): That sounds healthy, though.
ERNESTINE (wry): He ends with a sting. We aren't easier to know than the world is. Our selves are slippery too. So "I'm just being true to myself" can be bullshit as well.
-> enemy

== enemy
@page row
@panel compass
@panel fog
@cue music compass
VERA (neutral): One more thing. Isn't a lie worse? A liar is actually trying to fool you.
ERNESTINE (neutral): That's what most people think. Frankfurt disagrees.
ERNESTINE (neutral): The liar still respects the truth's authority. They defy it, but they have to keep track of it to do that.
ERNESTINE (neutral): The bullshitter ignores it entirely. And someone who stops caring long enough can lose the habit of noticing how things are at all.
ERNESTINE (stern): His line: "bullshit is a greater enemy of the truth than lies are."
VERA (aha): A liar needs the truth around. A bullshitter makes it irrelevant.
ERNESTINE (smile): And we tend to forgive bullshit more easily than lies. Which is exactly why it spreads.
-> ending

== ending
@page row
@panel frontpage | 1:58 AM.
@cue music end
VERA (neutral): Claim Check, final: {score} of 8 sorted on the first try. Three bins: TRUE, LIE and... the third one.
[score >= 7] ERNESTINE (smile): You'd make a fine copy chief. Don't tell anyone I said so.
[score >= 4 && score < 7] ERNESTINE (smile): Not bad for your first night. The hard ones are hard for everyone.
[score < 4] ERNESTINE (wry): Rough night. Read the essay. It's short, and funnier than you'd think.
VERA (happy): What do we call the third bin in a family newspaper?
ERNESTINE (wry): "Indifferent to the truth." Has a nice ring.
@page row
@panel credits
> Liar's Compass. Built with the ASCIIForge story kit.
> The ideas belong to Harry G. Frankfurt, On Bullshit (essay 1986; book, Princeton University Press, 2005), paraphrased here. Max Black's "humbug" is from his 1983 essay The Prevalence of Humbug. The Longfellow lines are from "The Builders" (1849).
> Humbug Hollow, its people and every example are fiction. Go read the original.
-> END
`;
