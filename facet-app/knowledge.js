// Built-in looksmaxxing / grooming guides. Written offline and tagged by how well supported each tip is.
// S = well supported (dermatology, sleep, nutrition consensus) · M = reasonable, mixed evidence or "it depends" · A = anecdotal / social-media trend.
export const TAGS = { S: ['Proven', 's'], M: ['Likely', 'm2'], A: ['Anecdotal', 'a2'] };

const eyeLead = P => {
  if (!P) return 'Eyes read "sharp" mostly from the frame around them (brows, lids, lashes, under-eye) plus how rested you look. The eyeball itself barely matters.';
  const e = P.eye, bits = [];
  bits.push(e.hunter ? 'You already lean hunter (low brow, positive tilt), so your job is to protect that look, not chase it' : e.hooded ? 'Your brow sits close to the eye (hooded look), so lid definition and a clean brow line matter most' : 'Your eyes are ' + e.shape + ' with ' + e.tiltName + ' tilt, so the biggest wins come from the frame, not the shape');
  if (P.skin && P.skin.under > 30) bits.push('your under-eye reads darker than your cheek, which softens the whole area');
  if (P.brow && P.brow.density < 28) bits.push('your brows read light, so they are not defining the eye yet');
  return bits.join('; ') + '.';
};

export const GUIDES = [
  { id: 'eyes', title: 'Make your eyes read sharper', keys: /\beye|hunter|canthal|tilt|hooded|almond|gaze|\blid\b|lash|squint/, lead: eyeLead, tips: [
    ['S', '<b>Sleep 7–9h and keep it regular.</b> Puffy lids and dull under-eyes are the fastest way to lose the "sharp" look. Cut late alcohol and very salty dinners, which also puff the eye area.'],
    ['S', '<b>Daily SPF 30+ and sunglasses.</b> Sun darkens the under-eye and ages the thin lid skin. It is the best long-term eye-area product there is.'],
    ['M', '<b>Clean the brow line.</b> Remove strays only below the natural line, never thin the arch. A brow that sits a touch higher and is well-filled makes the lid look more open; over-plucking does the opposite. Tinted brow gel or a pencil in short hair-like strokes fills gaps.'],
    ['M', '<b>Define the lash line.</b> Darker lashes make eyes read bigger and sharper: a lash tint at a salon, or a dark brown pencil pressed between the lashes (tightlining). Men do this without it looking like makeup.'],
    ['M', '<b>Reduce redness.</b> Screen breaks every 20 minutes, lubricating drops for dryness, and treating allergies make the whites look clearer. Avoid daily "redness relief" drops that cause rebound.'],
    ['M', '<b>Stay lean.</b> A lower body-fat level reduces lid and under-eye fullness and makes the orbital area look more carved.'],
    ['M', '<b>Photo angle:</b> camera at or slightly above eye level, chin a touch down, eyes looking up slightly. This is where most of the viral "hunter eyes" look comes from.'],
    ['A', '"Eye exercises", gua sha for the eye area and mewing for eye shape: no good evidence they change the eyes. Skip anything sold as "fixing" canthal tilt.'],
    ['M', '<b>Canthal tilt and eye shape are structural.</b> Changing them is a surgical decision for a qualified oculoplastic surgeon. A consult costs nothing and tells you the real risks.']
  ] },
  { id: 'undereye', title: 'Under-eye circles and puffiness', keys: /under.?eye|dark circle|bags|puff|tired|eye bag/, lead: P => P && P.skin ? 'Your latest scan shows under-eye contrast around ' + Math.round(P.skin.under) + '%. Cause matters: blue-purple tends to be thin skin and veins, brown tends to be pigment, a hollow shadow is structure.' : 'First work out the cause: blue-purple is usually thin skin and veins, brown is pigment, a shadow that moves with light is hollow structure.', tips: [
    ['S', 'Consistent sleep, water, and less alcohol and salt late in the day reduce puffiness.'],
    ['S', 'Daily SPF and sunglasses prevent pigment-type circles from deepening.'],
    ['M', 'A cold compress for a few minutes in the morning helps temporary puffiness.'],
    ['M', 'Caffeine or vitamin C eye creams can help a little. A retinoid at night may thicken the skin over months; start slowly.'],
    ['M', 'Treat allergies and sleep on a slightly raised pillow if you wake puffy.'],
    ['A', 'Cold dunking, ice rolling and lymph massage: temporary at best, nothing that lasts.'],
    ['M', 'Persistent dark circles or hollowness: a dermatologist can tell you whether it is pigment, vessels or volume, and what is safe to treat.']
  ] },
  { id: 'cheek', title: 'Show your cheekbones more', keys: /cheek|zygo|hollow|midface|mid face|sunken/, lead: P => P ? 'Your cheek-to-jaw ratio is ' + P.cheek.ratio.toFixed(2) + ' (' + P.cheek.level + '). In a front scan, cheekbones read from how much your face tapers below them, which leanness changes the most.' : 'Cheekbones show most when the face is lean and the light comes from the side.', tips: [
    ['S', '<b>Body fat is the lever.</b> Facial fat sits over the cheekbones. A steady, healthy deficit with enough protein and resistance training reveals structure. Avoid crash diets: they age the face.'],
    ['S', '<b>Sleep and less sodium/alcohol</b> reduce facial water retention that blurs definition.'],
    ['M', '<b>Light does half the job.</b> Soft light from the side, slightly above, carves the cheekbone. Flat front flash erases it.'],
    ['M', '<b>Hair:</b> keep volume at the crown and let sides stay tighter so the widest part of the face is the cheek, not the temple or jaw.'],
    ['M', '<b>Facial hair:</b> a cheek line that stops at the cheekbone and a clean neckline keeps the lower face from looking wider than the cheeks.'],
    ['A', 'Chewing exercises, "cheekbone massage" and mewing for cheekbones: weak evidence for adult bone change; some can strain the jaw joint.'],
    ['M', 'Fillers or implants are medical procedures with real risks. Only with a board-certified dermatologist or surgeon.']
  ] },
  { id: 'jaw', title: 'Sharpen your jawline', keys: /jaw|chin|gonial|neckline|double chin|square|submental/, lead: P => P ? 'Your jaw reads ' + P.jaw.type + ' (chin taper ' + Math.round(P.jaw.angle) + '°), jaw/cheek ratio ' + P.cheek.ratio.toFixed(2) + '. A front scan cannot see jaw angle, so these tips target what shows from the front.' : 'The jawline shows most when you are lean, hold good posture and keep a clean neckline.', tips: [
    ['S', '<b>Leanness.</b> Submental fat is the main thing hiding a jawline. Body-fat reduction cannot be targeted to the face, but it shows there.'],
    ['M', '<b>Posture.</b> Forward head posture pushes the chin down and back and creates a double-chin look. Wall stands and chin tucks several times a day help how the jaw reads.'],
    ['M', '<b>Neckline.</b> With a beard, shave below a line about two finger-widths above the Adam\'s apple and curve it up toward the ears. A sharp line is the cheapest jaw upgrade there is.'],
    ['M', '<b>Hair and collars:</b> tight sides and a clean nape make the jaw read stronger than shaggy sides do.'],
    ['M', 'Strengthening the neck with normal gym work (shrugs, neck curls with light load) adds frame below the jaw.'],
    ['A', 'Jawline exercisers, mastic gum and extra chewing: no good evidence, and overuse can cause jaw pain (TMJ) and uneven muscle growth.'],
    ['M', 'Bite and jaw structure (orthodontics, jaw surgery) are for an orthodontist or oral surgeon. Do not try DIY jaw procedures or "bone smashing".']
  ] },
  { id: 'skin', title: 'Better skin', keys: /skin|acne|pimple|pore|texture|glow|complexion|oily|dry|blemish|scar|redness|\btan\b|spf|sunscreen|retinol|retinoid/, lead: P => P && P.skin ? 'Skin evenness reads ' + Math.round(P.skin.even) + '%, redness ' + P.skin.red.toFixed(1) + '. A simple routine beats a long one.' : 'A simple routine beats a long one.', tips: [
    ['S', '<b>Daily SPF 30+</b> (broad-spectrum). It is the strongest anti-aging and anti-blotch step by far.'],
    ['S', '<b>Gentle cleanser and a moisturizer</b> that suits your skin type; avoid harsh scrubs.'],
    ['S', '<b>A retinoid at night</b> (adapalene over the counter, tretinoin by prescription) improves texture, acne and fine lines over 8–12 weeks. Start two nights a week and expect some irritation.'],
    ['M', 'Vitamin C in the morning for brightness; salicylic or azelaic acid for oily or bumpy skin. Change one product at a time so you know what works.'],
    ['M', 'Sleep, steady hydration, and fewer high-glycemic snacks help some people with acne.'],
    ['A', 'Home dermarolling, "skin cycling" plans with many actives and DIY masks: results vary and irritation is common. Do not layer many actives.'],
    ['S', 'Persistent or scarring acne: see a dermatologist early. Prescription treatments work and preventing scars is easier than fixing them.']
  ] },
  { id: 'brows', title: 'Better brows', keys: /brow/, lead: P => P && P.brow ? 'Brow definition reads ' + Math.round(P.brow.density) + '% and brow-to-eye distance ' + P.brow.lift.toFixed(2) + '.' : 'Brows frame the eye and are the cheapest big change.', tips: [
    ['S', 'Do not over-pluck. Hair that is removed too often may not grow back.'],
    ['M', 'Keep the natural shape; trim long hairs with small scissors and remove strays only below the line.'],
    ['M', 'Tinted gel or a pencil in short, hair-like strokes fills sparse spots; keep the tail and the body in line.'],
    ['M', 'A professional shaping once, then maintain at home, gives the best result. Brow lamination is a salon option for unruly hairs.'],
    ['A', 'Castor oil and "brow serums" for growth: weak evidence. Patience and not plucking matter more.']
  ] },
  { id: 'hair', title: 'Hair and haircut for your face', keys: /hair|haircut|fade|bald|thinning|hairline|barber/, lead: P => P ? 'Your face reads ' + P.face.name.toLowerCase() + '. ' + P.face.note + '.' : 'Hair is the frame of your face.', tips: [
    ['M', 'Ask a barber for a cut built around your face shape: volume on top lengthens a round face; shorter sides with some texture on top balance an oval; keep sides tighter on a wide forehead or jaw.'],
    ['M', 'Keep the hairline and nape clean every 2–3 weeks. Fresh edges make a face look sharper.'],
    ['M', 'Use a matte clay or paste for texture; heavy gel flattens the shape.'],
    ['S', 'Thinning hair: finasteride and minoxidil have good evidence, but they are medicines. A doctor or dermatologist should decide.'],
    ['A', 'Hair oiling, scalp massages and "growth" shampoos: little evidence; may help scalp health, not regrowth.']
  ] },
  { id: 'beard', title: 'Facial hair and grooming', keys: /beard|stubble|facial hair|shave|razor|patchy|goatee|mustache|moustache/, lead: P => P ? 'Facial-hair shadow ' + Math.round(P.m.facialHair || 0) + '%.' : 'Shape is more important than length.', tips: [
    ['M', 'Short, even stubble or a short beard with sharp lines can add jaw definition. Define the cheek line and neckline; do not let it grow into a bush.'],
    ['M', 'Patchy beard: let it grow 3–4 months before judging, trim evenly, and keep it short. Many patchy beards fill in.'],
    ['S', 'Shave with a sharp razor in the direction of growth, with a hot wash first, to avoid ingrown hairs; moisturize after.'],
    ['M', 'Minoxidil for beard growth is off-label. Ask a doctor first.']
  ] },
  { id: 'posture', title: 'Posture, neck and presence', keys: /posture|neck|slouch|forward head|shoulder|presence/, lead: () => 'Posture changes how your face and jaw read in every photo and in person.', tips: [
    ['M', 'Chin tucks and wall angels (a few minutes a day) help forward head posture.'],
    ['M', 'Strengthen the upper back and neck with rows and light neck work; desk breaks every 30–45 minutes.'],
    ['M', 'Screen at eye level, not below. "Text neck" shortens the neck line and softens the jaw.']
  ] },
  { id: 'sleep', title: 'Sleep, puffiness and glow', keys: /sleep|puff|water|hydrat|alcohol|salt|bloat|retention|energy|sodium/, lead: () => 'Sleep and water balance change how your face looks week to week more than anything you can buy.', tips: [
    ['S', '7–9h, regular schedule, dark room. Short sleep shows up in the eyes, skin tone and facial fullness.'],
    ['S', 'Alcohol and very salty meals puff the face; drink water across the day and keep alcohol low.'],
    ['M', 'Regular exercise and daylight in the morning improve skin tone and mood.'],
    ['M', 'Scan at the same time of day to compare fairly: faces are puffier right after waking.']
  ] },
  { id: 'teeth', title: 'Teeth and smile', keys: /teeth|smile|whiten|braces|invisalign|orthodon|tooth|\bgums?\b|\blips?\b/, lead: () => 'A clean, even smile is one of the most noticeable upgrades.', tips: [
    ['S', 'Brush twice a day, floss, and get a dental clean twice a year.'],
    ['S', 'Whitening: dentist-supervised or ADA-accepted products. Avoid abrasive charcoal products.'],
    ['S', 'Crooked or gapped teeth: ask an orthodontist about clear aligners or braces. It also helps bite health.'],
    ['M', 'Lip balm with SPF and hydration keeps the lips smooth.']
  ] },
  { id: 'body', title: 'Body fat, diet and training', keys: /fat|diet|lean|weight|gym|train|lift|muscle|cut\b|cutting|calorie|protein|food|workout|exercise/, lead: () => 'Body composition is the biggest change you can make to how your face reads.', tips: [
    ['S', 'A modest, steady calorie deficit (0.25–0.5 kg per week), high protein and resistance training. It shows in the face as a leaner jaw and more visible cheekbones.'],
    ['S', 'Avoid crash diets: they leave the face drawn and tired and are hard to keep up.'],
    ['M', 'Strength training for the whole body, including the neck and shoulders, improves frame and posture.'],
    ['S', 'If you have a history of disordered eating, talk to a doctor before dieting for looks.']
  ] },
  { id: 'photo', title: 'Lighting and photos', keys: /photo|picture|selfie|camera|angle|lighting|\blight|pic\b|instagram|profile pic|filter/, lead: () => 'Lighting and camera distance change how structure reads more than almost any product.', tips: [
    ['M', 'Soft light from a window in front of you, slightly above eye level, flatters most faces; avoid harsh overhead light and direct flash.'],
    ['M', 'Stand back and zoom in (or use the 2x lens) instead of holding the phone close; wide lenses up close distort the nose and chin.'],
    ['M', 'Camera at eye level or just above. Chin slightly forward and down, jaw relaxed.'],
    ['M', 'Scan in the same spot, same light and same time of day so Facet can compare fairly.']
  ] },
  { id: 'mew', title: 'Mewing and viral jaw tricks', keys: /mew|tongue posture|mouth tap|jaw exerc|chew|mastic|falim|jawline exer|bone ?smash|\bice\b|dunk|gua sha|facial massage|lymph/, lead: () => 'Short answer: most of this is not proven, and some of it is risky.', tips: [
    ['A', '<b>Mewing</b> (tongue posture): good for breathing habits in kids under orthodontic guidance. There is no solid evidence it reshapes adult bone. Harmless to try but do not count on it.'],
    ['A', '<b>Jaw exercisers, mastic gum, hard chewing:</b> build the chewing muscles at most, and can cause jaw pain (TMJ). Not recommended.'],
    ['A', '<b>Ice dunking and gua sha:</b> temporary de-puffing. Nothing structural.'],
    ['A', '<b>"Bonesmashing":</b> can cause real, permanent injury. Do not do it.'],
    ['S', 'What does work: leanness, sleep, skin, brows, hair, facial hair shape, posture and lighting.']
  ] },
  { id: 'trends', title: 'Looksmaxxing trends, what holds up', keys: /tiktok|trend|viral|reddit|youtube|forum|looksmax|looks max|softmax|hardmax|glow.?up|glowup|guide|research|advice/, lead: () => '"Looksmaxxing" mixes useful grooming with risky myths. A quick sort:', tips: [
    ['S', '<b>Softmaxxing that works:</b> sleep, SPF, skin routine, haircut, brows, beard shape, posture, leanness, clothes that fit, good lighting.'],
    ['M', '<b>Mixed:</b> teeth alignment and whitening, hair treatments, small makeup tricks like tightlining and brow gel.'],
    ['A', '<b>Mostly myths:</b> mewing for adults, jaw exercisers, "hunter eyes exercises", face yoga for structure.'],
    ['A', '<b>Avoid:</b> bonesmashing, DIY needling, unregulated steroid or peptide products, extreme dieting. They are risky and sometimes permanent.'],
    ['M', '<b>Hardmaxxing</b> (surgery, fillers, implants) is medical; only through a licensed specialist.']
  ] }
];

const IMPROVE = /sharp|improv|better|enhanc|fix|bigger|pop\b|stand out|how (can|do|to|should|would|could|i)|make (my|them|it|me|the)|boost|reduce|lose|get rid|increase|maxx|upgrade|look (less|more)|tips|advice|guide|routine|clearer|smoother|brighter|whiter|thicker|fuller|leaner/;
const ORDER = ['undereye', 'mew', 'trends', 'brows', 'beard', 'jaw', 'cheek', 'eyes', 'skin', 'hair', 'teeth', 'posture', 'sleep', 'body', 'photo'];
const topicOf = q => { for (const id of ORDER) { const g = GUIDES.find(x => x.id === id); if (g && g.keys.test(q)) return id; } return null; };
export const detectTopic = topicOf;
export const wantsHowTo = q => IMPROVE.test(q);

export function guideAnswer(topicId, P) {
  const g = GUIDES.find(x => x.id === topicId); if (!g) return null;
  const lead = g.lead ? g.lead(P) : '';
  const tips = g.tips.map(([t, txt]) => '<span class="tag ' + TAGS[t][1] + '">' + TAGS[t][0] + '</span>' + txt).join('\n\n');
  return '<b>' + g.title + '</b>\n' + lead + '\n\n' + tips;
}
export const SOURCE_NOTE = 'Tags show how well backed each tip is. These guides are written into Facet from mainstream dermatology, sleep, nutrition and grooming guidance. Facet cannot browse TikTok or Google on its own. Turn on <b>web research</b> in Privacy & data (add your own Claude key) and I will search the live web, cite pages and flag trend advice as anecdotal.';
