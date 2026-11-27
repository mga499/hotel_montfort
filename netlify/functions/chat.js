// netlify/functions/chat.js — démo Hôtel Montfort avec faux calendrier visible
const MODEL = process.env.OPENAI_MODEL || "gpt-5-mini";

// ===== FAUX CALENDRIER (modifiable) =====
const CHAMBRES = {
  standard: { prix: 180, nombre: 3 },
  suite:    { prix: 350, nombre: 1 }
};
const ACTIVITES = {
  spa:            { prix: 90,  heures: ["09:00", "11:00", "14:00", "16:00", "18:00"] },
  "cours de ski": { prix: 120, heures: ["09:00", "13:00"] }
};
let reservationsChambres = [
  { nom: "Dupont", type: "suite", arrivee: "2026-12-12", depart: "2026-12-15" },
  { nom: "Müller", type: "standard", arrivee: "2026-12-24", depart: "2026-12-27" }
];
let reservationsActivites = [
  { nom: "Smith", activite: "spa", date: "2026-12-12", heure: "14:00" },
  { nom: "Rossi", activite: "cours de ski", date: "2026-12-13", heure: "09:00" }
];

// ===== LOGIQUE DU CALENDRIER =====
const seChevauchent = (a1, d1, a2, d2) => a1 < d2 && a2 < d1;

function verifierChambres({ arrivee, depart }) {
  if (!arrivee || !depart || arrivee >= depart) return "Dates invalides.";
  const nuits = (new Date(depart) - new Date(arrivee)) / 86400000;
  return Object.entries(CHAMBRES).map(([type, c]) => {
    const prises = reservationsChambres.filter(r =>
      r.type === type && seChevauchent(arrivee, depart, r.arrivee, r.depart)).length;
    const libres = c.nombre - prises;
    return `${type} : ${libres > 0 ? libres + " libre(s)" : "complet"}, ${c.prix} CHF/nuit, total ${c.prix * nuits} CHF pour ${nuits} nuit(s)`;
  }).join("\n");
}

function reserverChambre({ nom, type, arrivee, depart }) {
  const c = CHAMBRES[type];
  if (!c) return "Type de chambre inconnu.";
  const prises = reservationsChambres.filter(r =>
    r.type === type && seChevauchent(arrivee, depart, r.arrivee, r.depart)).length;
  if (prises >= c.nombre) return "Désolé, plus de disponibilité pour ces dates.";
  reservationsChambres.push({ nom, type, arrivee, depart });
  return `Réservation confirmée : chambre ${type} au nom de ${nom}, du ${arrivee} au ${depart}.`;
}

function voirCreneaux({ activite, date }) {
  const a = ACTIVITES[activite];
  if (!a) return "Activité inconnue. Disponibles : spa, cours de ski.";
  const libres = a.heures.filter(h =>
    !reservationsActivites.some(r => r.activite === activite && r.date === date && r.heure === h));
  return libres.length ? `Créneaux libres le ${date} : ${libres.join(", ")} (${a.prix} CHF)` : "Complet ce jour-là.";
}

function reserverActivite({ nom, activite, date, heure }) {
  const a = ACTIVITES[activite];
  if (!a || !a.heures.includes(heure)) return "Créneau invalide.";
  if (reservationsActivites.some(r => r.activite === activite && r.date === date && r.heure === heure))
    return "Ce créneau vient d'être pris.";
  reservationsActivites.push({ nom, activite, date, heure });
  return `Rendez-vous confirmé : ${activite} le ${date} à ${heure} au nom de ${nom}.`;
}

const FONCTIONS = {
  verifier_chambres: verifierChambres,
  reserver_chambre: reserverChambre,
  voir_creneaux: voirCreneaux,
  reserver_activite: reserverActivite
};

// ===== ÉTAT DU CALENDRIER POUR L'AFFICHAGE =====
function etatCalendrier() {
  const jours = [];
  const debut = new Date();
  for (let i = 0; i < 14; i++) {
    const d = new Date(debut.getTime() + i * 86400000).toISOString().slice(0, 10);
    const lendemain = new Date(new Date(d).getTime() + 86400000).toISOString().slice(0, 10);
    const ligne = { date: d };
    for (const [type, c] of Object.entries(CHAMBRES)) {
      const prises = reservationsChambres.filter(r =>
        r.type === type && seChevauchent(d, lendemain, r.arrivee, r.depart)).length;
      ligne[type] = { libres: c.nombre - prises, total: c.nombre };
    }
    for (const [act, a] of Object.entries(ACTIVITES)) {
      const prises = reservationsActivites.filter(r => r.activite === act && r.date === d).length;
      ligne[act] = { libres: a.heures.length - prises, total: a.heures.length };
    }
    jours.push(ligne);
  }
  return jours;
}

// ===== OUTILS POUR L'IA =====
const OUTILS = [
  { type: "function", function: { name: "verifier_chambres",
    description: "Voir les chambres libres et les prix entre deux dates",
    parameters: { type: "object", properties: {
      arrivee: { type: "string", description: "AAAA-MM-JJ" },
      depart:  { type: "string", description: "AAAA-MM-JJ" } },
      required: ["arrivee", "depart"] } } },
  { type: "function", function: { name: "reserver_chambre",
    description: "Réserver une chambre une fois que le client a confirmé",
    parameters: { type: "object", properties: {
      nom: { type: "string" },
      type: { type: "string", enum: ["standard", "suite"] },
      arrivee: { type: "string" }, depart: { type: "string" } },
      required: ["nom", "type", "arrivee", "depart"] } } },
  { type: "function", function: { name: "voir_creneaux",
    description: "Voir les horaires libres pour le spa ou un cours de ski",
    parameters: { type: "object", properties: {
      activite: { type: "string", enum: ["spa", "cours de ski"] },
      date: { type: "string" } }, required: ["activite", "date"] } } },
  { type: "function", function: { name: "reserver_activite",
    description: "Réserver un créneau spa ou ski une fois que le client a confirmé",
    parameters: { type: "object", properties: {
      nom: { type: "string" },
      activite: { type: "string", enum: ["spa", "cours de ski"] },
      date: { type: "string" }, heure: { type: "string" } },
      required: ["nom", "activite", "date", "heure"] } } }
];

const INSTRUCTIONS = `Tu es l'assistant de l'Hôtel Montfort à Verbier (démo).
Réponds dans la langue du client (français, anglais, allemand...), de façon courte et chaleureuse.
Aujourd'hui nous sommes le ${new Date().toISOString().slice(0, 10)}.
Tu gères les réservations de chambres et les rendez-vous spa ou cours de ski.
Vérifie toujours la disponibilité avant de proposer, demande le nom du client,
et demande une confirmation avant de réserver. Check-in dès 15h, check-out avant 11h.`;

async function demanderIA(messages) {
  const rep = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: MODEL, messages, tools: OUTILS })
  });
  const data = await rep.json();
  return data.choices?.[0]?.message;
}

exports.handler = async (event) => {
  if (event.httpMethod === "GET")
    return { statusCode: 200, body: JSON.stringify({ calendrier: etatCalendrier() }) };
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "" };
  try {
    const { messages = [] } = JSON.parse(event.body || "{}");
    const propres = messages.slice(-12)
      .filter(m => ["user", "assistant"].includes(m.role))
      .map(m => ({ role: m.role, content: String(m.content).slice(0, 1000) }));

    const conversation = [{ role: "system", content: INSTRUCTIONS }, ...propres];
    let message = await demanderIA(conversation);

    for (let tour = 0; tour < 3 && message?.tool_calls?.length; tour++) {
      conversation.push(message);
      for (const appel of message.tool_calls) {
        const f = FONCTIONS[appel.function.name];
        const args = JSON.parse(appel.function.arguments || "{}");
        const resultat = f ? f(args) : "Outil inconnu.";
        conversation.push({ role: "tool", tool_call_id: appel.id, content: resultat });
      }
      message = await demanderIA(conversation);
    }

    return { statusCode: 200, body: JSON.stringify({ reponse: message?.content || null, calendrier: etatCalendrier() }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ reponse: null, calendrier: etatCalendrier() }) };
  }
};
