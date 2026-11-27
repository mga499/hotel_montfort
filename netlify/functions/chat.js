// netlify/functions/chat.js — démo Hôtel Le Mont-Fort avec faux calendrier (vue par mois)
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

// Date dans n jours, au format AAAA-MM-JJ
const dansJours = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// Réservations de départ : elles suivent la date du jour, pour que le planning ne soit jamais vide
function reservationsDeDepart() {
  return {
    chambres: [
      { nom: "Müller", type: "standard", arrivee: dansJours(1),  depart: dansJours(3) },
      { nom: "Favre",  type: "standard", arrivee: dansJours(2),  depart: dansJours(5) },
      { nom: "Dupont", type: "suite",    arrivee: dansJours(2),  depart: dansJours(5) },
      { nom: "Keller", type: "standard", arrivee: dansJours(9),  depart: dansJours(12) },
      { nom: "Rossi",  type: "suite",    arrivee: dansJours(15), depart: dansJours(18) },
      { nom: "Martin", type: "standard", arrivee: dansJours(26), depart: dansJours(30) }
    ],
    activites: [
      { nom: "Smith",   activite: "spa",          date: dansJours(1),  heure: "14:00" },
      { nom: "Weber",   activite: "spa",          date: dansJours(1),  heure: "16:00" },
      { nom: "Bianchi", activite: "cours de ski", date: dansJours(2),  heure: "09:00" },
      { nom: "Meier",   activite: "cours de ski", date: dansJours(2),  heure: "13:00" },
      { nom: "Dupont",  activite: "spa",          date: dansJours(3),  heure: "11:00" },
      { nom: "Keller",  activite: "cours de ski", date: dansJours(10), heure: "09:00" }
    ]
  };
}

// Les réservations en cours. La page les garde en mémoire et les renvoie à chaque message.
let etat = reservationsDeDepart();

const estDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s));
const texte = (s) => String(s || "").slice(0, 40);

// Vérifie les réservations renvoyées par la page avant de les utiliser
function nettoyer(r) {
  if (!r || !Array.isArray(r.chambres) || !Array.isArray(r.activites)) return null;
  return {
    chambres: r.chambres.slice(0, 200)
      .filter(x => x && CHAMBRES[x.type] && estDate(x.arrivee) && estDate(x.depart) && x.arrivee < x.depart)
      .map(x => ({ nom: texte(x.nom), type: x.type, arrivee: x.arrivee, depart: x.depart })),
    activites: r.activites.slice(0, 200)
      .filter(x => x && ACTIVITES[x.activite] && estDate(x.date))
      .map(x => ({ nom: texte(x.nom), activite: x.activite, date: x.date, heure: texte(x.heure) }))
  };
}

// ===== LOGIQUE DU CALENDRIER =====
const seChevauchent = (a1, d1, a2, d2) => a1 < d2 && a2 < d1;

function verifierChambres({ arrivee, depart }) {
  if (!estDate(arrivee) || !estDate(depart) || arrivee >= depart) return "Dates invalides.";
  const nuits = Math.round((new Date(depart) - new Date(arrivee)) / 86400000);
  return Object.entries(CHAMBRES).map(([type, c]) => {
    const prises = etat.chambres.filter(r =>
      r.type === type && seChevauchent(arrivee, depart, r.arrivee, r.depart)).length;
    const libres = c.nombre - prises;
    return `${type} : ${libres > 0 ? libres + " libre(s)" : "complet"}, ${c.prix} CHF/nuit, total ${c.prix * nuits} CHF pour ${nuits} nuit(s)`;
  }).join("\n");
}

function reserverChambre({ nom, type, arrivee, depart }) {
  const c = CHAMBRES[type];
  if (!c) return "Type de chambre inconnu.";
  if (!estDate(arrivee) || !estDate(depart) || arrivee >= depart) return "Dates invalides.";
  const prises = etat.chambres.filter(r =>
    r.type === type && seChevauchent(arrivee, depart, r.arrivee, r.depart)).length;
  if (prises >= c.nombre) return "Désolé, plus de disponibilité pour ces dates.";
  etat.chambres.push({ nom: texte(nom), type, arrivee, depart });
  return `Réservation confirmée : chambre ${type} au nom de ${nom}, du ${arrivee} au ${depart}.`;
}

function voirCreneaux({ activite, date }) {
  const a = ACTIVITES[activite];
  if (!a) return "Activité inconnue. Disponibles : spa, cours de ski.";
  if (!estDate(date)) return "Date invalide.";
  const libres = a.heures.filter(h =>
    !etat.activites.some(r => r.activite === activite && r.date === date && r.heure === h));
  return libres.length ? `Créneaux libres le ${date} : ${libres.join(", ")} (${a.prix} CHF)` : "Complet ce jour-là.";
}

function reserverActivite({ nom, activite, date, heure }) {
  const a = ACTIVITES[activite];
  if (!a || !a.heures.includes(heure)) return "Créneau invalide.";
  if (!estDate(date)) return "Date invalide.";
  if (etat.activites.some(r => r.activite === activite && r.date === date && r.heure === heure))
    return "Ce créneau vient d'être pris.";
  etat.activites.push({ nom: texte(nom), activite, date, heure });
  return `Rendez-vous confirmé : ${activite} le ${date} à ${heure} au nom de ${nom}.`;
}

const FONCTIONS = {
  verifier_chambres: verifierChambres,
  reserver_chambre: reserverChambre,
  voir_creneaux: voirCreneaux,
  reserver_activite: reserverActivite
};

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
      arrivee: { type: "string", description: "AAAA-MM-JJ" },
      depart:  { type: "string", description: "AAAA-MM-JJ" } },
      required: ["nom", "type", "arrivee", "depart"] } } },
  { type: "function", function: { name: "voir_creneaux",
    description: "Voir les horaires libres pour le spa ou un cours de ski",
    parameters: { type: "object", properties: {
      activite: { type: "string", enum: ["spa", "cours de ski"] },
      date: { type: "string", description: "AAAA-MM-JJ" } },
      required: ["activite", "date"] } } },
  { type: "function", function: { name: "reserver_activite",
    description: "Réserver un créneau spa ou ski une fois que le client a confirmé",
    parameters: { type: "object", properties: {
      nom: { type: "string" },
      activite: { type: "string", enum: ["spa", "cours de ski"] },
      date: { type: "string", description: "AAAA-MM-JJ" },
      heure: { type: "string", description: "HH:MM" } },
      required: ["nom", "activite", "date", "heure"] } } }
];

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

function instructions() {
  const maintenant = new Date();
  return `Tu es l'assistant de l'Hôtel Le Mont-Fort à Verbier (démo).
Réponds dans la langue du client (français, anglais, allemand...), de façon courte et chaleureuse.
Aujourd'hui nous sommes le ${JOURS[maintenant.getUTCDay()]} ${maintenant.toISOString().slice(0, 10)}.
Tu gères les réservations de chambres et les rendez-vous spa ou cours de ski.
Vérifie toujours la disponibilité avant de proposer, demande le nom du client,
et demande une confirmation avant de réserver. Check-in dès 15h, check-out avant 11h.`;
}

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
  const config = { chambres: CHAMBRES, activites: ACTIVITES };

  // Ouverture de la page : on envoie le planning de départ
  if (event.httpMethod === "GET")
    return { statusCode: 200, body: JSON.stringify({ reservations: reservationsDeDepart(), config }) };
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "" };

  try {
    const { messages = [], reservations } = JSON.parse(event.body || "{}");
    etat = nettoyer(reservations) || reservationsDeDepart();

    const propres = messages.slice(-12)
      .filter(m => ["user", "assistant"].includes(m.role))
      .map(m => ({ role: m.role, content: String(m.content).slice(0, 1000) }));

    const conversation = [{ role: "system", content: instructions() }, ...propres];
    let message = await demanderIA(conversation);

    // L'IA peut consulter puis réserver : jusqu'à 3 tours d'outils
    for (let tour = 0; tour < 3 && message?.tool_calls?.length; tour++) {
      conversation.push(message);
      for (const appel of message.tool_calls) {
        const f = FONCTIONS[appel.function.name];
        let resultat = "Outil inconnu.";
        try { if (f) resultat = f(JSON.parse(appel.function.arguments || "{}")); }
        catch (e) { resultat = "Demande invalide."; }
        conversation.push({ role: "tool", tool_call_id: appel.id, content: resultat });
      }
      message = await demanderIA(conversation);
    }

    return { statusCode: 200, body: JSON.stringify({ reponse: message?.content || null, reservations: etat, config }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ reponse: null }) };
  }
};
