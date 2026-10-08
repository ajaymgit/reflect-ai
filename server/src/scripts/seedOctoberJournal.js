// Seeds 31 continuous, long-form journal entries for the entire month of
// October 2026 (Oct 1 - Oct 31, 2026).
//
// Follows Nora Whitfield's narrative throughline continuing directly from
// seedShowcaseAccount.js (which ended on Sep 30 with "Going into October, I
// want to keep doing the same small things...").
// Cast: Theo (partner), Val (run club friend), Renata (manager at Arcvale),
// Carol (mom), Owen (brother visiting from Chicago Oct 21-25), Dr. Osei (therapist),
// and Pepper (cat).
//
// Every single entry is strictly >= 250 words, interconnected chronologically,
// and runs through the real ReflectAI pipeline (extractThemes for themes,
// encryption setters on JournalEntry, and embedJournalEntry for semantic search).
//
// Run from server/: node src/scripts/seedOctoberJournal.js
// Or with npm: npm run seed-october

import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import HealthData from "../models/HealthData.js";
import JournalEntry from "../models/JournalEntry.js";
import User from "../models/User.js";
import { env } from "../shared/config/env.js";
import { extractThemes } from "../shared/utils/extractThemes.js";
import { embedJournalEntry } from "../shared/services/embeddings.js";

const SHOWCASE_EMAIL = "showcase@reflectai.com";
const SHOWCASE_PASSWORD = "Showcase@123";
const SHOWCASE_NAME = "Nora Whitfield";

export const octoberEntries = [
  {
    date: "2026-10-01",
    mood: "reflective",
    title: "October Baseline",
    tags: ["intentions", "running", "routine"],
    content: `Woke up at 6:15 this morning to the distinct smell of autumn in the air—sharp, damp, and smelling faintly of fallen maple leaves from the park across the street. The apartment was colder than usual, and Pepper was curled into a tight gray crescent against the crook of my knees, completely refusing to move until I physically shifted the duvet. It’s the first day of October, and unlike August when I was frantically trying to prove I belonged at Arcvale, or September when the campaign launch chewed through my nervous system, today felt remarkably steady.

Met Val at the river trail at 7 for our usual Thursday run. The morning mist was hovering just above the water, obscuring the far bank until the sun burned through around mile two. We ran an easy four miles, keeping the pace conversational. I told her that my goal for this month isn't another big breakthrough or dramatic lifestyle overhaul. After two months of intense upheaval and learning hard lessons about speaking up, what I actually want from October is just to sustain the baseline: keep running Tuesday and Thursday mornings, keep the Friday sessions with Dr. Osei, call Mom every Sunday without waiting for her to reach out first, and leave my laptop closed after seven in the evening.

Val laughed and called it my "unglamorous maintenance era," which is probably accurate, but there’s a quiet dignity in maintenance. It’s easy to feel ambitious when there’s a crisis or a deadline pushing adrenaline into your veins; it’s much harder to treat an ordinary Thursday with respect. Came home, showered, and drank coffee while Pepper chased dust motes in the sunbeam by the balcony door. Theo had left a note on the island reminding me he’d be home late from the clinic tonight. For the first time in months, that didn't trigger a flutter of work guilt. Ready for this month.`,
  },
  {
    date: "2026-10-02",
    mood: "calm",
    title: "Tolerating the Quiet",
    tags: ["therapy", "boundaries", "work"],
    content: `Had my regular Friday morning session with Dr. Osei, and we spent nearly forty minutes unpacking a strange discomfort I’ve been feeling over the last couple of days: the difficulty of simply tolerating quiet. At Arcvale, the post-launch phase has settled into a routine rhythm of monitoring metrics and reviewing early customer engagement data. Renata didn't ping me once after 5 PM yesterday, and my inbox was down to four unread messages by mid-afternoon. Instead of feeling relaxed, I noticed my shoulders tightening around 3 o'clock, my brain actively hunting for an emergency or assuming I’d forgotten some critical deliverable.

Dr. Osei pointed out that when your nervous system has spent weeks running on high alert—like the five-week sprint to the September 6th campaign launch—calm doesn't register as peace; it registers as a drop in surveillance. You feel vulnerable because you're not bracing. That reframe landed right in the center of my chest. It made me realize that I’ve spent years using anxiety as a substitute for vigilance, believing that if I'm not worried, I must be dropping the ball.

We agreed on a concrete practice for the weekend: whenever I feel that phantom urge to open Slack or check analytics, pause, take three long exhales, and name three physical sensations in the room. I tried it at 6 PM when I shut my work laptop. I sat on the couch, felt the rough texture of the wool throw pillow, listened to the low hum of the refrigerator, and watched Pepper grooming his paws on the rug. The urge to check work passed after about two minutes.

Theo brought home Thai food, and we spent the evening watching a documentary about deep-sea creatures without discussing deadlines once. Feeling a genuine, grounded calm settle into my body tonight.`,
  },
  {
    date: "2026-10-03",
    mood: "happy",
    title: "Farmers Market Morning",
    tags: ["relationships", "gratitude", "home"],
    content: `Woke up without an alarm for the first time in what feels like weeks. Theo was already up making pour-over coffee, and the apartment had that wonderful lazy Saturday light spilling across the kitchen floor. We walked over to the neighborhood farmers market around 9:30, bundled up in light jackets against the crisp autumn chill. It’s funny to think back to our first trip to this market in August, when every vendor felt unfamiliar and I kept silently comparing the stalls to the market back in Chicago. Today, the woman selling sourdough recognized us and asked if we wanted the seeded loaf again, and the apple farmer let us sample three different varieties of heirloom Honeycrisps before we bought a peck.

We ended up buying a small sugar pumpkin, a bunch of deep orange dahlias, two pints of sweet cider, and enough root vegetables to feed an army. On the walk back, Theo took my hand and asked how my head felt after yesterday’s conversation with Dr. Osei. It felt so good to say "quiet" and mean it honestly. I didn't feel that nervous buzz humming under my skin.

We spent the afternoon pottering around the apartment. Theo roasted squash seeds with smoked paprika and sea salt, while I arranged the dahlias in the ceramic pitcher Owen gave me for my birthday. Pepper spent an hour attacking a rogue pumpkin stem across the floor before collapsing in an exhausted heap on the sunny patch of the rug. Later in the afternoon, we made cider mimosas and sat on the balcony wrapped in blankets, watching the trees along the street lose their yellow leaves. Simple days like this used to make me restless, like I was wasting precious production time. Now, they feel like the whole point.`,
  },
  {
    date: "2026-10-04",
    mood: "reflective",
    title: "The Sunday Call",
    tags: ["family", "habits", "reflection"],
    content: `Called Mom at 10 AM, keeping the promise I made to myself in September to initiate our Sunday conversations rather than letting them slide until guilt forces a hurried catch-up. She answered on the second ring, sounding surprised and visibly pleased through FaceTime. She was sitting in the sunroom with her tea, looking out at the big oak tree in the backyard that has apparently turned brilliant scarlet over the past week.

We talked for nearly forty-five minutes. She told me all the neighborhood gossip from back home—the Henderson house finally sold, the church bazaar had to move indoors because of rain, and her book club had an argument about a mystery novel that ended in laughter. For the first time in months, I didn't feel that defensive prickle of homesickness or guilt while listening to her. In August, hearing about ordinary life back in Chicago felt like an indictment of my choice to move away, as if by moving forward with my career at Arcvale I was abandoning my family. Today, hearing her voice just felt warm and reassuring, like a bridge between the life I came from and the one I’m actively building here.

I told her about my runs with Val, about Pepper's ridiculous antics, and about the pumpkin sitting on our kitchen counter. She asked if Theo was eating well, which made me laugh because Theo is the one cooking ninety percent of our meals. After we hung up, I spent the afternoon simmering a big pot of lentil and vegetable soup that filled the kitchen with rosemary and garlic. Owen texted a photo of a coffee shop near his office, asking if I had any free weekends coming up. I replied immediately telling him October was wide open. It feels good to be reachable without feeling drained.`,
  },
  {
    date: "2026-10-05",
    mood: "happy",
    title: "Q4 Performance Sync",
    tags: ["work", "confidence", "growth"],
    content: `Monday morning at the office felt completely different from the dread-heavy Mondays of August. The whole marketing team gathered in the main conference room at 10 for our monthly campaign review. The metrics from the September 6th launch are officially in, and they exceeded leadership's conservative projections across the board: landing page conversions are up 28%, and customer retention on the newly designed onboarding flow—the one I spent weeks agonizing over—hit a four-quarter high.

Renata started the meeting by projecting the dashboard onto the wall and specifically highlighting the creative direction and simplified user flow. She turned directly to me in front of the VP and the full department and said, "Nora’s insistence on protecting the core user journey made this campaign sing." Hearing my name attached to the work without having to battle for credit felt like a massive payoff for that terrifying conversation we had back in September. It confirmed that speaking up didn't brand me as difficult; it established me as someone whose standards matter.

After the sync, Renata pulled me aside near the coffee station and mentioned that executive leadership wants Arcvale to mount an ambitious holiday initiative launching in mid-November. She casually tossed out, "I'm thinking you could lead the entire brand strategy again." My initial, automatic reflex was an eager "Yes, absolutely!"—the old people-pleasing urge to take on the world. But I caught myself before the words left my mouth. Instead, I smiled and said, "I'd love to explore that. Let’s sit down Wednesday to look at scope, timelines, and resource allocation before we lock it down."

Renata paused for half a second, smiled, and said, "Smart. Put 30 minutes on my calendar." Walking back to my desk, my heart was thumping, but it was excitement, not anxiety. Progress isn't just speaking up when you're hurt; it's pausing before you overcommit.`,
  },
  {
    date: "2026-10-06",
    mood: "calm",
    title: "Pacing and Splits",
    tags: ["running", "friendship", "boundaries"],
    content: `River trail run with Val at 6:45 AM. The temperature was hovering right around forty-five degrees, cold enough to see our breath in misty puffs as we stretched near the footbridge. We set off at an easy 9:30 pace, heading north toward the marina. About two miles in, I noticed I was instinctively pushing the pace on the gradual uphill stretch, trying to match the stride of a college-aged runner who had passed us earlier.

Val touched my elbow and said, "Hey, who are we racing today?" I laughed, dropped my shoulders, and eased back into our rhythm. During the cooldown walk, she brought up something she sees constantly in her physical therapy clinic: people who enter running or training with an 'all-or-nothing' mindset, pushing their threshold on every single workout until a hamstring or an Achilles forces them to stop for six months. She said endurance isn't built in the sprint; it’s built in the miles where you could easily go faster but choose not to because you know tomorrow demands energy too.

Her words felt like an exact metaphor for my career right now. I told her about Renata’s holiday campaign pitch yesterday and my conscious choice not to instantly say yes to whatever wild timeline leadership dreams up. Val nodded vigorously and said, "Protecting your pace is a professional skill, Nora. It’s not laziness."

We grabbed hot oat milk lattes at the bakery by the tram station. Sitting by the window with warm mugs, watching commuters rushing in the gray drizzle, I felt a deep sense of gratitude for having met Val. Two months ago, this city was a blank map filled with strangers. Now, I have someone who calls me out when I'm running too fast, both on the trail and in my head.`,
  },
  {
    date: "2026-10-07",
    mood: "stressed",
    title: "Pepper's Little Scare",
    tags: ["pets", "relationships", "gratitude"],
    content: `Had a sudden spike of panic this morning that completely derailed my planned schedule. Pepper didn't come running when I opened the wet food can at 7 AM, which is completely out of character for a cat whose entire morning revolves around eating. When I found him under the bed, he was lethargic, curled tightly, and refused treats. By 11, he had thrown up twice and looked completely miserable.

My brain immediately went to worst-case scenarios, cycling through catastrophic veterinary diagnoses while I tried to finish an urgent email draft for Renata. I called the veterinary clinic down the block, and they told me to bring him in immediately for an emergency drop-in. I shut my laptop, sent a quick note to Renata saying a domestic emergency had come up, and carried Pepper in his travel carrier down three flights of stairs in the cold wind.

Theo left the hospital clinic where he works during his 30-minute lunch break and met me right in the vet's waiting room. Seeing him walk through the door with his stethoscope still looped around his jacket pocket dissolved half of the knot in my stomach. The vet examined Pepper thoroughly, took an X-ray, and discovered he had ingested a two-inch piece of craft twine from one of the decorative squash displays. Luckily, it hadn't formed an obstruction, and after a dose of anti-nausea medication and subcutaneous fluids, Pepper was declared stable and safe to take home.

By 3 PM, we were back in the apartment. Pepper was already purring and sipping water, looking slightly bewildered by his ordeal. I texted Renata an update, and she was completely gracious, telling me to take the rest of the day. Theo kissed my forehead before heading back to work, saying, "See? We handled it." Sitting here watching Pepper sleep safely on the rug, my adrenaline has finally dissipated, replaced by enormous relief.`,
  },
  {
    date: "2026-10-08",
    mood: "reflective",
    title: "The Holiday Campaign Pitch",
    tags: ["work", "boundaries", "growth"],
    content: `Run club was brisk this morning—my legs felt heavy after yesterday's vet stress, but getting four miles in along the river helped flush the residual cortisol out of my system. Val cheered when I told her Pepper was totally fine and back to his mischievous self.

At 2 PM, Renata and I sat down for our one-on-one to discuss the proposed holiday campaign. Back in August, walking into Renata’s glass office felt like entering an interrogation room; today, I carried my notebook with clear talking points already outlined. She walked through leadership's vision: an interactive gift-finding engine paired with customer testimonial reels, launching the Monday before Thanksgiving. The creative ambition was exciting, but the timeline compressed design, copywriting, and technical QA into less than three weeks.

Instead of nodding along or bottling my objections to vent to Theo later, I laid it out plainly: "The concept is strong, and I want to lead it. But if we launch on November 23rd with this scope, our QA window is four business days. If engineering catches a single major tracking bug, we’ll be putting out fires over Thanksgiving weekend. We either need to reduce the initial interactive module to a curated guide, or shift launch to November 16th by freezing creative requirements this Friday."

Renata leaned back in her chair, tapped her pen, and looked at the whiteboard. There was a pause that in August would have sent me into a spiral of self-doubt. Then she said, "You're completely right about Thanksgiving weekend. Let’s freeze creative this Friday and pull the kickoff forward so we have ten days of buffer."

I walked out of that office feeling taller. No anger, no passive-aggressive silence, no 9 PM email drafted and deleted three times. Just a calm, direct professional boundary that protected both the work and my sanity.`,
  },
  {
    date: "2026-10-09",
    mood: "calm",
    title: "Early Counter-Moves",
    tags: ["therapy", "reflection", "self-trust"],
    content: `Friday morning therapy with Dr. Osei felt almost celebratory today. I recounted yesterday's conversation with Renata about the holiday campaign, specifically highlighting how different my internal state was compared to the August review where Renata had claimed my concept as her own and I stayed mute.

Dr. Osei pointed out the difference between what she called "retrospective boundary setting" and "real-time boundary setting." In August and early September, my boundaries were always post-hoc—I would absorb unrealistic pressure, smile, let resentment simmer for three weeks, and then finally snap or crash. Yesterday, the boundary happened in the room, at the moment of conception, before any resentment had a chance to breed. She asked me what it felt like in my body while I was speaking to Renata. I thought about it and realized my jaw wasn't clenched, my throat wasn't tight, and my heart wasn't racing. It just felt like stating an objective fact about physics: you cannot put twelve gallons of water into a ten-gallon bucket.

She said, "You're learning to trust that people won't abandon you or fire you simply because you tell them the truth about capacity." That statement hit deep. Growing up, being the reliable, low-maintenance child was my strategy for staying safe and loved. Translating that into adulthood meant assuming that any friction was fatal. Seeing that friction can actually produce better outcomes and earn respect from someone like Renata is slowly rewiring that old code.

Tonight, Theo and I cooked homemade pizza from scratch. We put on jazz, let the crust get blistered in the oven, and laughed as Pepper investigated the flour dust on the floor. I felt completely present in the room, untethered from Monday.`,
  },
  {
    date: "2026-10-10",
    mood: "happy",
    title: "A Saturday of Secondhand Finds",
    tags: ["friendship", "home", "gratitude"],
    content: `Spent the late morning with Val exploring the vintage furniture and antique shops tucked away in the old industrial district near the railyard. It was a glorious autumn afternoon—clear blue sky, cold wind, and yellow leaves swirling across the brick sidewalks. We stopped for coffee and warm cardamom buns at a tiny Scandinavian bakery where the steam from the espresso machine fogged up the front windows.

Val has an incredible eye for vintage decor. In the back room of a crowded salvage shop, amidst stacks of mid-century lamps and vintage record crates, we stumbled across a small, solid walnut side table with tapered legs and brass-capped feet. It was marked for next to nothing because the top had a faint water ring. Val examined it like a surgeon and said, "Ten minutes with walnut oil and fine steel wool, and this will look like a four-hundred-dollar Danish heirloom." We carried it between the two of us down the street to my building, laughing every time a gust of wind caught Val’s scarf.

When we got it upstairs, Theo was at the kitchen table reading medical journals. He immediately cleared a corner of the living room next to the armchair, inspected the joinery, and helped me clean and oil the wood. By 4 PM, the water mark had completely vanished, the grain was glowing a deep warm honey-brown, and my small ceramic reading lamp was sitting on top of it.

Later, Val stayed for a glass of red wine, and Pepper, having entirely forgiven the human race for Wednesday's vet trip, climbed onto her lap and fell asleep purring like a chainsaw. Looking around our living room tonight, it doesn't feel like a temporary rental anymore. It feels like our home, filled with things we chose and friends who walk in without knocking.`,
  },
  {
    date: "2026-10-11",
    mood: "happy",
    title: "Owen is Coming",
    tags: ["family", "anticipation", "connection"],
    content: `Did my Sunday morning phone call with Mom right after breakfast. She was in high spirits because her garden had produced a surprise late harvest of autumn raspberries, which she was planning to freeze for Thanksgiving pies. We talked about her upcoming doctor's checkup and the neighbor's roof repairs, our conversation flowing with an ease that would have seemed impossible during the strained, anxious weeks of August.

Right as we were wrapping up, my phone buzzed with an incoming FaceTime call from Owen. Mom stayed on the line for a three-way call, and Owen announced with a dramatic drumroll that his vacation days were officially approved: he bought round-trip tickets to visit us from Wednesday, October 21st, to Sunday, October 25th! He’s flying straight in from O'Hare on an evening flight.

I felt an immediate burst of pure, unadulterated joy. Last August, when everyone was at the lake house and I was sitting alone on our apartment floor crying over photos of the dock, having Owen visit felt like an impossible distant dream. Knowing he’ll be here in ten days made the whole month feel brighter. He started listing all the things he wants to do—he wants to see the river trail I run on every week, visit the Arcvale office to see where his "big-shot sister" works, and go to an authentic neighborhood dive bar.

After the call, Theo and I started making a mental list of preparations: picking up fresh linens for the fold-out couch, stocking the fridge with the local hard cider Owen loves, and clearing closet space. There's a particular kind of sweetness in showing someone who knows your past the new life you've built from scratch. I cannot wait.`,
  },
  {
    date: "2026-10-12",
    mood: "calm",
    title: "The Revised Timeline Holds",
    tags: ["work", "boundaries", "growth"],
    content: `Monday morning team stand-up at Arcvale was the true test of Thursday’s conversation with Renata. When she opened the meeting, she projected the updated holiday campaign roadmap on the main screen. Sure enough, the timeline reflected the exact changes we agreed upon: creative freeze set for this Friday, an expanded ten-day QA buffer, and a clean launch target of November 16th.

A junior designer on our team, Chloe, visibly exhaled in relief when she saw the timeline. Afterward, she came by my desk and confessed that she had been terrified about having to work over the Thanksgiving weekend to patch potential holiday release bugs. I shared with her what Dr. Osei and Val have been teaching me over the last two months—that speaking up about constraints isn't weakness; it’s the most responsible thing an engineer or designer can do for the product. Seeing her shoulders drop the way mine did when Derek finally agreed to scope adjustments back during the Meridian crunch felt like a full-circle moment.

I spent the afternoon drafting the high-level creative themes for the holiday campaign: warmth, deliberate presence, and human connection in an increasingly rushed world. Writing copy for a campaign centered on intentionality felt completely authentic because it’s the exact lesson I’ve been living out in my own life this autumn.

Left the office at 5:15 PM while the sun was still casting long amber rays across the buildings. Walked home through the park, stopped to watch kids feeding ducks by the pond, and enjoyed the walk without feeling compelled to hurry. When I got home, Theo was chopping garlic for pasta, and Pepper greeted me at the door with a polite chirp. The house feels peaceful tonight.`,
  },
  {
    date: "2026-10-13",
    mood: "happy",
    title: "Autumn Miles",
    tags: ["running", "health", "gratitude"],
    content: `Tuesday run club was magical this morning. The thermometer read forty-two degrees when we started at 6:45 AM, and there was a light frost coating the wooden railings along the river pier. Val and I both wore long sleeves and running gloves for the first time this season. Once we got through the initial half-mile warm-up, my legs felt remarkably light, finding a smooth, effortless rhythm that carried us across four and a half miles without a single hitch.

On the return stretch along the waterfront, the skyline was glowing pink against the sunrise, and the city felt quiet and clean. Val and I started discussing running the local Autumn Harvest 10K together on the weekend before Thanksgiving. Back in August, when I showed up to run club unable to finish four miles without gasping for breath and questioning my sanity, the idea of racing a 10K would have felt like a joke. Today, the idea felt not just doable, but exciting.

We stopped at the corner deli on the walk back for hot bagels and coffee. We talked about Owen’s upcoming visit next week, and Val insisted that she wants to meet him. We made a plan for her to join Theo, Owen, and me for dinner and drinks on Friday night at the brewery near the old warehouse district.

Back at the apartment, I took a long, steaming shower, stretched out my calves on the foam roller, and sat down at my desk with an energized, clear head. My resting heart rate on my watch has dropped steadily over the last three weeks, down into the low sixties. Physical recovery is catching up with mental recovery. It’s amazing what happens when you stop pouring adrenaline into your bloodstream all day.`,
  },
  {
    date: "2026-10-14",
    mood: "calm",
    title: "A Quiet Wednesday",
    tags: ["home", "work", "solitude"],
    content: `Theo had a double shift at the hospital clinic today, leaving the apartment to me, Pepper, and a quiet Wednesday evening. In the past, whenever Theo worked late, I would almost automatically fill the void with more work—opening Jira, redesigning presentation slides for the third time, or scrolling endlessly through competitor marketing emails under the guise of "research." I used to treat empty hours as an emergency that needed to be paved over with productivity.

Tonight, when 6 PM arrived, I deliberately closed my laptop, slid it into my work tote, and zipped the bag shut. I put on a kettle of herbal mint tea, turned on the small brass-footed lamp on the new walnut side table, and sat in the armchair with an actual physical novel I’ve been meaning to read since July. Pepper immediately hopped into my lap, circled twice, and tucked his chin over my wrist, making it physically impossible to do anything other than turn pages with my free hand.

It took about twenty minutes for my brain to stop suggesting tasks. I noticed the familiar restlessness—that twitch in the fingers that wants to reach for a phone or refresh Slack—and I just let it be there without obeying it. By 7:30, the restlessness had completely evaporated, replaced by the deep, comforting absorption of reading a good story while rain tapped softly against the balcony glass.

I heated up a bowl of the lentil soup from Sunday, ate quietly at the small kitchen table, and listened to the rain. There is a profound difference between loneliness and solitude. In August, an evening alone in this new city would have felt like isolation. Tonight, it felt like peaceful sanctuary. Counting down the days until Owen arrives next week.`,
  },
  {
    date: "2026-10-15",
    mood: "reflective",
    title: "Sealing a Letter for Spring",
    tags: ["future-self", "time-capsule", "check-in"],
    revealAt: "2027-04-15",
    content: `Sealing this entry as a time capsule, set to open six months from today on April 15, 2027.

Future Nora: If you're reading this, winter has passed, spring is breaking across the city, and the holiday campaign you're currently preparing for is a distant memory in the Q4 archive. I'm writing this on a Thursday evening after a solid five-mile run with Val and a productive creative review with Renata. The walnut table is glowing in the corner, Pepper is sleeping on Theo's jacket, and Owen’s flight lands in less than a week.

I want to know if the lessons from this autumn actually held once the novelty wore off. When the holiday rush hit in November and December, did you protect your boundaries with Renata, or did you slip back into the old reflex of working past midnight to prove you're indispensable? Did you run that 10K with Val in November? How was Owen’s visit—did you manage to just enjoy being with your brother, or did you spend the whole weekend stressing about whether your apartment and your life looked impressive enough?

More than anything, I want you to remember what October felt like. It was the first month since the cross-country move where you stopped feeling like an impostor in your own skin. It was the month you learned that speaking up in real time creates peace, not conflict, and that quiet days are something to be cherished rather than feared.

If work is stressful right now in April, or if life feels heavy, take a breath, look down at your running shoes, and remember that you know how to build a life. Be kind to yourself.`,
  },
  {
    date: "2026-10-16",
    mood: "reflective",
    title: "Pre-Visit Reflections",
    tags: ["therapy", "family", "self-awareness"],
    content: `Dr. Osei and I spent our Friday session talking about Owen’s visit next week. It was one of those sessions where you start by describing practical logistics—train schedules, restaurant bookings, guest linens—and end up uncovering a deeply rooted psychological script you didn't even realize you were running.

She asked me a simple question: "What are you worried Owen will think when he visits?" The honest answer came out before I could censor it: I'm terrified he'll think I haven't succeeded enough to justify moving away. In my head, because I made the radical choice to leave Chicago, leave our family, and move halfway across the country for this job at Arcvale, everything here has to look pristine. The apartment needs to be immaculate, my job needs to look effortless and prestigious, and my life needs to look undeniably exciting—otherwise, what was the sacrifice for?

Dr. Osei gently challenged that premise. She reminded me that Owen isn't an auditor coming to evaluate my return on investment; he’s my younger brother who misses me and wants to eat tacos and talk about music. Staging a performance of "successful adult life" will only exhaust me and keep us at arm's length. What actually builds connection is letting him see the real, messy reality: the unfinished guest room, the weird radiator clanking in the hallway, and the fact that I still get anxious sometimes.

That realization lifted a massive weight off my shoulders. I don't need to curate a showcase for Owen. I just need to open the door, make him a cup of coffee, and let him into my ordinary days. Walked home through the brisk autumn air feeling grounded and genuinely excited rather than performatively stressed.`,
  },
  {
    date: "2026-10-17",
    mood: "calm",
    title: "Preparing the Nest",
    tags: ["home", "relationships", "anticipation"],
    content: `Spent the day turning the apartment into a welcoming guest space for Owen's arrival on Wednesday. Theo and I treated it like a fun team project rather than a stressful chore. We put on an upbeat indie playlist, opened the windows to let the crisp October breeze air out the rooms, and tackled one task at a time.

We pulled out the fold-out sofa bed in the second room, put on fresh cotton sheets, and layered it with a thick wool quilt and extra pillows. I cleared out two drawers in the dresser so Owen won't have to live out of his duffel bag for four days, and put a little basket on the bedside table with phone chargers, local trail maps, and a bottle of sparkling water. Theo went to the specialty bottle shop down the street and bought a four-pack of the crisp dry cider from Michigan that Owen loves, along with some local cheeses and snacks.

In the afternoon, I gave the kitchen and living room a thorough clean, vacuuming up every stray bit of Pepper's gray fur from the rug and couches. Pepper, of course, inspected the newly made sofa bed by immediately curling up in the exact center of the duvet and taking a three-hour nap, as if testing it for quality assurance.

By 5 PM, the whole place smelled of lemon oil, lavender linen spray, and fresh apples. We sat on the couch with glasses of cider, exhausted in that satisfying, physical way that comes from domestic work. Looking around, the apartment feels ready, warm, and lived-in. In four days, my brother will be sitting right here on this couch. It feels wonderful to have a home I'm genuinely proud to share.`,
  },
  {
    date: "2026-10-18",
    mood: "happy",
    title: "Baking and Check-Ins",
    tags: ["family", "home", "gratitude"],
    content: `Woke up early to the sound of steady rain outside. Sunday morning call with Mom happened while I was in the kitchen with flour up to my elbows. She gave me her exact measurements for the cinnamon-apple Dutch baby pancake that Owen and I used to beg for on chilly autumn mornings when we were kids. She was laughing over FaceTime as I tried to convert her "handful of flour" and "generous lump of butter" into actual tablespoons.

She sounded so happy knowing Owen and I would be together this week. She told me, "Take lots of pictures, Nora, but don't spend the whole time behind the camera. Just be together." Hearing that from Mom felt like a gentle blessing on the whole trip. It reminded me how much our family dynamic has softened since I stopped viewing every phone call through the lens of obligation and began approaching them with genuine presence.

The Dutch baby puffed up golden and bubbling in the cast-iron skillet, smelling of vanilla, nutmeg, and caramelized apples. Theo and I devoured half of it warm right out of the pan with maple syrup, while rain drummed against the glass.

Later in the afternoon, I prepped a sourdough loaf to ferment in the fridge overnight so I can bake fresh bread for Owen’s first breakfast here on Thursday. Owen texted our group chat a screenshot of his boarding pass for Wednesday evening with the caption: "Prepare the feast, Whitfield." Three days away. Work will be busy Monday and Tuesday with the holiday campaign deliverables, but having this visit waiting on Wednesday evening makes every task feel light.`,
  },
  {
    date: "2026-10-19",
    mood: "calm",
    title: "Holiday Deck v1 Complete",
    tags: ["work", "focus", "achievement"],
    content: `A remarkably productive, focused Monday at Arcvale. Today was the internal deadline for submitting v1 of the holiday campaign strategy deck, and for the first time in my career, I wrapped a major deliverable without staying past 6 PM or feeling my stomach tie itself into knots.

Because Renata and I had agreed on the scope and timeline adjustments early last week, the work was clean and structured. The deck outlined the narrative arc for the brand, the modular interactive gift guide layout, and the asset production schedule leading up to the November 16th launch. I walked through the slides with Chloe and our lead copywriter at 3 PM, incorporated their feedback in an hour, and sent the complete presentation to Renata at 5:15 PM with a clear executive summary.

Her reply came back twenty minutes later: "This is sharp, thoughtful, and realistic. Exactly what leadership needs to see. Go home, Nora."

Walking out of the office into the cool October dusk, I felt an almost surreal sense of ease. I remember the nightmare of September 1st, when an engineer and I were frantically debugging landing page tracking until 9 PM while my sleep frayed and panic set in. Today was the exact opposite: organized, collaborative, and contained within normal business hours.

Walked the long way home along the river under the glowing amber streetlamps. The cold breeze felt invigorating against my face. When I unlocked the front door, Pepper rubbed against my ankles, and Theo looked up from the stove where he was roasting chicken thighs with rosemary. "Deck submitted?" he asked. "Deck submitted," I answered. Two days until Owen gets here. Everything is falling into place.`,
  },
  {
    date: "2026-10-20",
    mood: "happy",
    title: "Eve of Arrival",
    tags: ["running", "friendship", "anticipation"],
    content: `Tuesday morning run with Val was brisk, wet, and full of good energy. A light mist was hanging over the river trail, and the yellow leaves on the path were slick underfoot, so we kept our pace moderate and focused on staying upright. We ran four miles, our breath clouding in the cold air, talking almost the entire time about Owen’s arrival tomorrow night.

Val was full of questions about him—what he does, what he’s like, whether he has my same dry sense of humor. I told her that Owen is the person who can make me laugh until I can't breathe simply by making a specific face across a crowded dinner table. She promised that on Friday night, when we all meet up for drinks at the brewery, she will make sure he feels thoroughly initiated into our local crew.

Spent the rest of the workday tying up loose ends so I won't have to carry any mental baggage into the long weekend. Renata scheduled the formal executive presentation of the holiday deck for next Tuesday, which means my calendar for Thursday and Friday is blissfully light—mostly just async design reviews and copy approvals. I can take Thursday afternoon off completely to hang out with Owen without feeling like I'm neglecting my responsibilities.

Tonight, Theo and I did one final pass over the apartment. Sourdough loaf is shaped and proofing in the basket for tomorrow's bake, the guest towels are stacked in the bathroom, and the cider is chilling in the fridge. Owen lands tomorrow at 6:40 PM at Gate 14. I keep checking the clock like a kid waiting for Christmas morning. It’s hard to believe he’ll actually be here tomorrow.`,
  },
  {
    date: "2026-10-21",
    mood: "happy",
    title: "He's Here",
    tags: ["family", "reunion", "gratitude"],
    isKeepsake: true,
    content: `Owen is here. Writing this late at night from the couch while he and Theo are in the kitchen arguing good-naturedly about the best way to brew cold brew coffee.

I drove out to the airport terminal around 6:15 PM to wait at baggage claim. When I saw him come down the escalator in his worn green canvas jacket, carrying his beat-up duffel bag, my chest tightened in the best possible way. We hugged for a solid minute right by the carousel—that familiar hug that smells like home, cold terminal air, and stale airplane pretzels. He pulled back, looked at me, and said, "Look at you! You actually look like a city person."

On the drive back into town, he pressed his face against the passenger window, taking in the bridges and the glowing downtown skyline. When we walked into our apartment, Pepper immediately trotted over to sniff Owen’s boots, rubbed vigorously against his shins, and hopped into his lap the second Owen sat on the sofa. Theo came out with two cold ciders, and we ordered takeout from our favorite neighborhood Italian bistro—handmade gnocchi with sage butter and wood-fired pizza.

We sat around our small kitchen table for three hours, eating, drinking, and talking. Owen told us all about his new apartment in Logan Square, the music festival he went to in September, and our cousin's ridiculous wedding drama. I had prepared myself for the possibility of feeling awkward or trying too hard to impress him, as Dr. Osei and I had discussed. But none of that happened. It just felt like my brother was sitting in my kitchen, where he belonged. A core memory day. I'm keeping this one forever.`,
  },
  {
    date: "2026-10-22",
    mood: "happy",
    title: "Showing Him the Trail",
    tags: ["family", "running", "city-life"],
    content: `Woke up at 7 to the smell of fresh sourdough baking in the oven. Owen was already awake, sitting on the balcony in Theo’s oversized fleece jacket with a mug of coffee, watching the morning fog roll over the rooftops.

Around 8:30, Val met us at the apartment lobby, and the three of us went for an easy three-mile jog along the river trail. Watching Owen experience the trail for the first time made me see it with fresh eyes. When we hit the overlook near the suspension bridge where the skyline reflects across the water, he stopped mid-stride, pulled out his phone, and said, "Okay, Nora, I get it now. I see why you picked this place." Hearing him say that felt like an invisible knot unraveling behind my ribs. For months, I had been carrying this unspoken worry that my family secretly resented me for leaving; having him validate the beauty of what I’d chosen felt profoundly healing.

After running, we took him to the corner bakery for cardamom buns and giant lattes. Val and Owen hit it off immediately, bonding over a shared disdain for bad airport coffee and debating the merits of different running shoes.

In the afternoon, I took two hours off while Theo was at work to walk Owen through my daily neighborhood route: the bookstore where I bought the walnut table, the tram station, the park with the big willows, and even the outside of the Arcvale building. He pointed out small details I had already stopped noticing—the architectural gargoyles on the old bank building, the smell of roasted nuts from a street cart. Showing him my life didn't feel like a performance; it just felt like sharing a gift. Tonight we’re cooking dinner at home and resting our legs.`,
  },
  {
    date: "2026-10-23",
    mood: "happy",
    title: "Worlds Colliding",
    tags: ["friendship", "family", "work"],
    content: `Today was what I can only describe as a wonderful collision of worlds.

I had a couple of light check-ins at Arcvale this morning, so I brought Owen along to the office around noon to show him around and treat him to lunch at the rooftop cafe. Renata was walking by the design floor, and I introduced them. She was warm, charismatic, and told Owen, "Your sister is the strategic backbone of our holiday campaign—we’d be in chaos without her." Owen grinned, nudged me with his elbow, and said, "Yeah, she's always been bossy, glad she's getting paid for it now." Everyone laughed, and for the first time since starting this job in August, I felt zero anxiety about my personal and professional identities overlapping.

Tonight was the big group outing. Theo, Owen, Val, and I met up at the craft brewery in the warehouse district around 7 PM. The place was packed with weekend energy—string lights, long communal wooden tables, and the smell of woodsmoke and hops in the autumn air. We ordered wood-fired burgers, soft pretzels with beer cheese, and flights of local amber ales.

Val and Owen spent an hour swapping embarrassing stories about me from high school versus my early days at run club. Theo sat with his arm around my shoulders, laughing so hard he had tears in his eyes. At one point, I looked around the table at the three of them—my partner, my brother, and my best friend in this new city—all laughing together under the warm glow of the patio heaters. Two months ago, I was sitting alone in an unfamiliar apartment wondering if I'd ever feel tethered here. Tonight, I felt rooted to the center of the earth.`,
  },
  {
    date: "2026-10-24",
    mood: "reflective",
    title: "The Balcony Conversation",
    tags: ["family", "reflection", "gratitude"],
    isKeepsake: true,
    content: `Our last full day together before Owen flies back to Chicago tomorrow, and it was perhaps the most meaningful day of the entire month.

We spent the afternoon exploring the art museum near the civic center, wandering through the galleries without any schedule or rush. We spent twenty minutes sitting in front of a massive canvas of stormy seas, just talking quietly about art, about our dad, and about how weird it is to realize you're officially in your late twenties and making decisions that actually shape the trajectory of your life. We had street tacos from a truck parked outside the museum, sitting on granite steps in the afternoon sun while yellow birch leaves fell into our laps.

Tonight, after Theo went to sleep around 10:30, Owen and I took two mugs of hot chamomile tea, wrapped ourselves in heavy blankets, and went out onto the balcony. The city was quiet beneath us, just the occasional hum of a distant bus and the cold wind in the street trees.

Owen looked over at me and said, "Can I tell you something honestly?" My old defensive reflex spiked for a second, but I took a breath and nodded. He said, "When you moved in August, Mom and I were worried about you. You looked so burned out before you left Chicago, like you were carrying a weight you couldn't put down. But watching you this week with Theo, with Val, at your office... you look happier and lighter than you have in three years. I'm really proud of you, Nora."

I started crying right there on the balcony, tears hot against the cold air. To hear that from the person who has seen me at my most frazzled, anxious, and insecure was everything. A keepsake memory for a lifetime.`,
  },
  {
    date: "2026-10-25",
    mood: "calm",
    title: "A Full Goodbye",
    tags: ["family", "gratitude", "closure"],
    content: `Drove Owen to the airport this afternoon for his 3:30 flight back to Chicago.

The contrast between this airport goodbye and the gut-wrenching feeling of leaving Chicago back in August was stark. In August, parting felt like tearing a seam, accompanied by a hollow ache of isolation and a desperate question of whether I was making a terrible mistake. Today, the goodbye was warm, grounded, and full. We stood near the security line, hugged tightly, and Owen said, "See you at Thanksgiving, Whitfield. Don't let Pepper forget me." I watched him walk through security, turn around to wave one last time, and disappear toward his gate. I walked back to the car with tears in my eyes, but they were tears of fullness, not grief.

On the drive back from the airport, I called Mom via the car Bluetooth. Owen had already texted her that he had cleared security. Mom and I talked through the whole visit—how much fun we had, how well Owen and Theo get along, and how we’re coordinating Thanksgiving travel plans for late November. There was no guilt, no passive-aggressive distance, just a normal, warm family conversation.

When I got home around 5 PM, the apartment felt quiet, but it was a comfortable, peaceful quiet. The bed in the second room was unmade, Owen’s empty cider bottles were rinsed on the counter, and Pepper was curled on the sofa where Owen had been sitting. Theo and I stripped the guest bed together, started a load of laundry, and made a simple dinner of grilled cheese and tomato soup. Owen’s visit didn't disrupt the life I’m building here; it integrated with it perfectly. Feeling profoundly grateful tonight.`,
  },
  {
    date: "2026-10-26",
    mood: "calm",
    title: "Back in the Saddle",
    tags: ["work", "focus", "confidence"],
    content: `Returned to the office this morning after an emotionally rich, full weekend. I expected to feel the usual Monday drag or a lingering post-social hangover, but instead, I sat down at my desk feeling grounded, refreshed, and clear-headed.

At 11 AM, Renata and I had our executive review with the VP to present the finalized holiday campaign deck. Two months ago, this exact scenario—presenting to the VP with Renata—resulted in that agonizing meeting where Renata took credit for my ideas and I sat silently stewing in anger. Today was a completely different story. Renata kicked off the presentation by giving high-level context and then immediately handed the floor to me: "Nora designed the strategic framework and asset roadmap, so I'll let her walk through the core pillars."

I presented the twelve slides calmly, clearly, and without a trace of the frantic imposter syndrome that used to make my throat tight. When the VP asked a tough question about our contingency plan if the interactive gift engine ran into technical delay, I didn't get defensive; I simply pointed to the modular fallback design we had pre-built into the schedule. The VP nodded, smiled, and said, "This is the most organized holiday plan I've seen in three years. Full approval to proceed."

After the meeting, Renata gave me a high-five in the hallway and said, "Flawless execution, Nora." Walking back to my desk, I realized how much my relationship with authority and visibility has transformed. When you communicate early, respect your own boundaries, and do solid work, you don't have to fight for respect—it happens naturally.

Left the office at 5:30 PM, caught the tram, and enjoyed an easy evening with Theo and Pepper.`,
  },
  {
    date: "2026-10-27",
    mood: "reflective",
    title: "Honoring the Fatigue",
    tags: ["running", "health", "self-care"],
    content: `Tuesday morning run club with Val. The weather was damp and gray, thirty-nine degrees with a biting wind coming off the river. From the very first half-mile, my legs felt like lead pipes. Every stride felt heavy, my breathing was ragged, and I had zero pop in my calves.

Old Nora—the one from August and September—would have beaten herself up for it, assumed she was losing fitness, and forced herself through all five miles out of sheer stubborn guilt. Today, when we hit the two-mile turnaround, I looked at Val and said, "My body is totally wiped from the weekend and hosting Owen. I need to walk the rest of this."

Val didn't bat an eye. She immediately slowed to a walk, looped her arm through mine, and said, "Good call. You hosted your brother for four days, showed him the whole city, and crushed an executive presentation yesterday. Your nervous system is just catching up."

We walked the two miles back along the water, watching the mist rise off the river and laughing about Owen’s commentary on our local coffee shops. She reminded me of something crucial: taking a walking day isn't a failure of discipline; it’s an act of intelligence. Pushing through exhaustion just to check a box is ego, not health.

By the time I got home and took a hot shower, my body felt relaxed rather than punished. I spent the workday pacing myself deliberately, drinking hot lemon water, and taking real five-minute screen breaks between tasks. Honoring fatigue instead of fighting it might be the hardest habit I've had to learn, but it pays off immediately.`,
  },
  {
    date: "2026-10-28",
    mood: "calm",
    title: "Small Domestic Graces",
    tags: ["relationships", "gratitude", "home"],
    content: `A crisp, sunny mid-week Wednesday. Arcvale was busy with holiday campaign asset production—reviewing photography selects, approving promotional copy, and coordinating with the engineering team on tracking tags. It was a lot of detailed, granular work, but the atmosphere on the marketing floor was collaborative and light. Chloe, the junior designer, stopped by my desk with a mockup of the email headers that looked stunning, and I made sure to send a note to the whole team praising her eye for typography.

Left the office right at 5:30 PM. The sun was setting behind the city skyline in brilliant shades of violet and gold, and the air smelled of woodsmoke from the residential neighborhood south of the avenue. Walked the mile and a half home instead of taking the tram just to enjoy the evening chill.

When I opened the front door, the apartment was warm and smelled incredible. Theo was standing at the stove with his sleeves rolled up, listening to a podcast, stirring a big pan of roasted root vegetables, Brussels sprouts, and sausages glazed with maple mustard. He had already poured me a small glass of pinot noir and set it next to the cutting board.

I walked up behind him, wrapped my arms around his waist, and rested my cheek against his back for a long minute. "Good day?" he asked gently. "A really good day," I replied.

We ate dinner at the kitchen counter, talking about holiday travel plans and whether we should carve pumpkins this weekend for Halloween. It’s the small, predictable routines of care—the hot dinner waiting, the glass of wine poured, the clean kitchen—that make a life feel secure. Deep, abiding contentment tonight.`,
  },
  {
    date: "2026-10-29",
    mood: "happy",
    title: "Under Autumn Leaves",
    tags: ["running", "nature", "reflection"],
    content: `Thursday run club this morning was easily one of the most beautiful runs of my entire life. After Tuesday’s heavy, sluggish walking day, my body had completely rebounded. The temperature was forty-four degrees, crisp and dry, with bright autumn sunshine cutting through the trees along the river parkway.

The trail was completely carpeted in gold, crimson, and copper leaves. As Val and I ran our four miles, every gust of wind sent showers of leaves drifting down around us like confetti. My stride felt effortless, my breathing deep and steady. Somewhere around mile three, crossing the high arched footbridge over the river with the water sparkling below, I felt a sudden, overwhelming wave of joy wash over me so intensely that I had to smile out loud.

I looked at the city skyline in front of us, the river flowing steadily beneath, and Val running easily by my side. I realized with absolute clarity: I am not just surviving in this city anymore. I live here. This is my river, this is my running route, these are my trees, and this is my community. The profound displacement that haunted my first six weeks here—the feeling of being an impostor living out of unpacked boxes in someone else’s life—has completely dissolved.

Val and I finished the run with a brisk stride, grabbed hot cinnamon tea at our usual cafe, and sat on the wooden bench outside watching dogs play in the leaf piles. She mentioned she had already signed us up for the Autumn Harvest 10K on November 21st. I didn't feel a flicker of doubt. "Let's do it," I said. Two days left in October. My heart is completely full.`,
  },
  {
    date: "2026-10-30",
    mood: "reflective",
    title: "October Retrospective",
    tags: ["therapy", "growth", "reflection"],
    content: `Final Friday therapy session of the month with Dr. Osei, and we used the time to take a wide-angle look back across the entire arc of October.

She pulled out her notes from our very first session in early September—when I was recovering from the post-launch crash, crying over missed calls with Mom, and terrified that speaking up to Renata would get me fired. She read a quote back to me from my intake notes: "I feel like I have to earn my right to take up space by being constantly exhausted."

Hearing those words read aloud felt like listening to a description of someone else entirely. The transformation over the last eight weeks, and especially throughout October, has been remarkable. Over these thirty-one days, I didn't have a single burnout crash. I didn't have a single late-night passive-aggressive spiral over unspoken work frustration. When Renata proposed an unrealistic holiday timeline, I negotiated scope calmly and immediately in the room. When Pepper had his vet scare, Theo and I handled it as a team. I called Mom every single Sunday without being prompted. And when Owen visited, I opened our home with warmth instead of performing an audition for his approval.

Dr. Osei smiled and asked, "What do you think was the difference?" I thought about it carefully. The difference wasn't working harder or trying to be a 'better person.' The difference was removing the drama and committing to the small, unglamorous baseline: the Tuesday/Thursday runs, the Friday sessions, the Sunday calls, and saying the true thing early instead of late.

Walking home through the chilly afternoon dusk, I felt an immense, quiet pride. Real change isn't a lightning bolt. It's thirty-one days of ordinary, faithful choices.`,
  },
  {
    date: "2026-10-31",
    mood: "happy",
    title: "Halloween on the Balcony",
    tags: ["relationships", "friendship", "gratitude"],
    isKeepsake: true,
    content: `Halloween evening, and the perfect closing chapter for this month.

Val came over to our apartment around 4 PM, carrying a massive carving pumpkin, a bag of spiced apple cider donuts, and a playlist of spooky jazz. Theo had already cleared off the wooden patio table on our balcony and laid down old newspaper. The three of us spent two hours sitting outside in sweaters and beanies, carving jack-o'-lanterns while the twilight turned the sky deep indigo over the city.

Theo carved an intricate medical skull into his pumpkin, which looked equal parts terrifying and anatomically precise. Val carved a hilarious crooked-toothed monster, while I went classic: triangle eyes, a wide toothy grin, and stars carved along the top. Pepper watched us with wide, suspicious eyes through the glass balcony door, occasionally batting at the pumpkin guts we scraped onto the paper.

Theo roasted the pumpkin seeds with tamari and garlic, and we drank hot mulled cider on the balcony as the neighborhood came alive with trick-or-treaters down on the street below. We heard children laughing, saw tiny ghosts and superheroes running between brownstone stoops, and lit candles inside our three pumpkins. Seeing their warm orange glow illuminate our balcony railing felt like a beacon marking how far we’ve come.

Sitting here tonight with Theo on one side, Val on the other, Pepper finally curled contentedly on my feet, and three glowing pumpkins keeping watch over our city, I don't need anything else. October gave me back my life, my voice, and my peace. Tomorrow November begins, and for the first time in a very long time, I am moving forward without fear.`,
  },
];

export function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

// PRNG for consistent health data generation matching seedShowcaseAccount.js
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function estimateStressScore({ restingHeartRate, sleepHours }) {
  let score = 50;
  if (Number.isFinite(restingHeartRate)) score += (restingHeartRate - 62) * 1.1;
  if (Number.isFinite(sleepHours)) score += (7 - sleepHours) * 6;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function buildOctoberHealthRows(userId) {
  const rand = mulberry32(20261001);
  const rows = [];
  const skippedDates = new Set(["2026-10-04", "2026-10-14", "2026-10-18", "2026-10-27"]);

  for (let day = 1; day <= 31; day++) {
    const dayStr = String(day).padStart(2, "0");
    const dateStr = `2026-10-${dayStr}`;
    if (skippedDates.has(dateStr)) continue;

    // Baseline: healthy integrated recovery, with slightly higher steps during Owen's visit (Oct 21-25)
    let baseSteps = 7200;
    let baseSleep = 7.6;
    let baseHr = 64;

    if (day >= 21 && day <= 25) {
      baseSteps = 10400; // lots of walking around the city with Owen
      baseSleep = 7.8;
      baseHr = 65;
    } else if (day === 7) {
      // Pepper vet scare day
      baseSleep = 6.4;
      baseHr = 72;
      baseSteps = 5100;
    }

    const steps = Math.round(baseSteps + (rand() * 2 - 1) * 1200);
    const sleepHours = Math.round((baseSleep + (rand() * 2 - 1) * 0.5) * 10) / 10;
    const restingHeartRate = Math.round(baseHr + (rand() * 2 - 1) * 2.5);
    const stressScore = estimateStressScore({ restingHeartRate, sleepHours });

    rows.push({
      userId,
      date: new Date(`${dateStr}T12:00:00Z`),
      sleepHours,
      steps,
      stressScore,
      restingHeartRate,
      completeness: 0.88,
      confidence: 0.9,
      source: "apple_health",
    });
  }
  return rows;
}

export async function run() {
  await mongoose.connect(env.MONGO_URI);

  // Validate every entry is >= 250 words
  const invalidWordCount = octoberEntries
    .map((e) => ({ date: e.date, title: e.title, words: wordCount(e.content) }))
    .filter((e) => e.words < 250);

  if (invalidWordCount.length > 0) {
    console.error("Error: Found entries with fewer than 250 words:", invalidWordCount);
    await mongoose.disconnect();
    process.exit(1);
  }

  // Target user: showcase by default, or demo if flag --demo passed
  const isDemo = process.argv.includes("--demo");
  const targetEmail = isDemo ? env.DEMO_EMAIL : SHOWCASE_EMAIL;

  let user = await User.findOne({ email: targetEmail });
  if (!user) {
    if (!isDemo) {
      const passwordHash = await bcrypt.hash(SHOWCASE_PASSWORD, 10);
      user = await User.create({ name: SHOWCASE_NAME, email: SHOWCASE_EMAIL, passwordHash });
      console.log(`Created new showcase user: ${SHOWCASE_EMAIL}`);
    } else {
      console.error(`Demo user (${env.DEMO_EMAIL}) not found. Please run npm run seed first.`);
      await mongoose.disconnect();
      process.exit(1);
    }
  }

  console.log(`Targeting user: ${user.email} (${user.name})`);

  // Clear existing October entries for idempotency
  const startOct = new Date("2026-10-01T00:00:00.000Z");
  const endOct = new Date("2026-10-31T23:59:59.999Z");

  const deletedJournals = await JournalEntry.deleteMany({
    userId: user._id,
    createdAt: { $gte: startOct, $lte: endOct },
  });
  console.log(`Cleared ${deletedJournals.deletedCount} existing October journal entries for ${user.email}.`);

  const deletedHealth = await HealthData.deleteMany({
    userId: user._id,
    date: { $gte: startOct, $lte: endOct },
  });
  console.log(`Cleared ${deletedHealth.deletedCount} existing October health records for ${user.email}.`);

  // Build journal docs
  const journalDocs = octoberEntries.map((e, idx) => {
    const createdAt = new Date(`${e.date}T20:${30 + (idx % 20)}:00Z`);
    const doc = {
      userId: user._id,
      content: e.content.trim(),
      mood: e.mood,
      title: e.title,
      tags: e.tags,
      themes: extractThemes(e.content),
      createdAt,
      updatedAt: createdAt,
    };
    if (e.isKeepsake) doc.isKeepsake = true;
    if (e.revealAt) doc.revealAt = new Date(`${e.revealAt}T09:00:00Z`);
    return doc;
  });

  const createdJournals = await JournalEntry.create(journalDocs);
  console.log(`\nSuccessfully created ${createdJournals.length} journal entries for October 2026!`);

  // Embed journal entries for semantic search
  console.log("Generating embeddings for semantic search...");
  let embeddedCount = 0;
  for (const entry of createdJournals) {
    const ok = await embedJournalEntry(entry);
    if (ok) embeddedCount++;
    process.stdout.write(ok ? "." : "x");
  }
  console.log(`\nEmbedded ${embeddedCount}/${createdJournals.length} entries.`);

  // Health data for October
  const healthRows = buildOctoberHealthRows(user._id);
  await HealthData.create(healthRows);
  console.log(`Seeded ${healthRows.length} health data rows across October 2026.`);

  console.log("\nSummary of October entries:");
  octoberEntries.forEach((e) => {
    console.log(`- ${e.date} [${e.mood.toUpperCase()}] "${e.title}": ${wordCount(e.content)} words (tags: ${e.tags.join(", ")})${e.isKeepsake ? " [Keepsake]" : ""}${e.revealAt ? " [Time Capsule]" : ""}`);
  });

  console.log("\nDone seeding October data.");
  await mongoose.disconnect();
}

// Only run automatically if invoked directly from CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
