// XORA — script.js
// 100 % vanilla JS, aucune dépendance de build.
// - Menu mobile
// - Pictogrammes Lucide (CDN unpkg, licence ISC)
// - Tarifs dynamiques : les plans viennent de la base de données via
//   l'API publique de la plateforme (GET /api/v1/portail/plans).
//   Les prix affichés ne sont donc jamais figés dans le site : ils sont
//   configurés par Lexora Inc. dans l'espace super-admin.
//   Si l'API est injoignable, un repli affiche les valeurs du seed
//   (identiques à celles en base) avec une mention explicite.
// - Bascule Mensuel / Annuel des tarifs
// - Portail public (lot Portail Statistiques) : beacon de visite
//   POST /api/v1/portail/visite (une fois par session et par page),
//   zone partenaires alimentée par GET /api/v1/portail/statistiques
//   et compteur de vues par GET /api/v1/portail/statistiques-visites.
//   Aucun chiffre figé : si l'API est injoignable, les blocs sont
//   simplement masqués.
// - Formulaire d'abonnement : envoi réel vers
//   POST /api/v1/portail/souscrire (demande validée ensuite par le
//   super-admin). En cas d'échec, aucune fausse confirmation.

(function () {
  "use strict";

  /* ---------- Configuration (un seul endroit) ---------- */
  // URL de base de l'API de la plateforme (préprod Render).
  // À mettre à jour lors de la migration production (Hetzner).
  var XORA_API_BASE = "https://lexora-api-hnrx.onrender.com";
  var PLANS_URL = XORA_API_BASE + "/api/v1/portail/plans";
  var SOUSCRIRE_URL = XORA_API_BASE + "/api/v1/portail/souscrire";
  var CONTACT_URL = XORA_API_BASE + "/api/v1/portail/contact";
  // Portail public — statistiques partenaires et suivi des visites
  // (lot Portail Statistiques, 2026-11-28). Contrats figés par le brief :
  //   GET  /api/v1/portail/statistiques        -> { nbAssociationsPartenaires, nbMembresTotal, derniereAssociation: { nom, dateAdhesion } }
  //   POST /api/v1/portail/visite             -> body { "page": "index" }
  //   GET  /api/v1/portail/statistiques-visites -> { total, parPays: [{ pays, total }], parPage: [{ page, total }] }
  //   (l'API renvoie « total » par pays/page ; « vues » est accepté
  //   aussi par tolérance dans normaliserStatsVisites).
  // Comme pour les plans, aucun chiffre n'est figé dans le site : si
  // l'API est injoignable, les blocs concernés sont simplement masqués.
  var STATS_URL = XORA_API_BASE + "/api/v1/portail/statistiques";
  var VISITE_URL = XORA_API_BASE + "/api/v1/portail/visite";
  var STATS_VISITES_URL = XORA_API_BASE + "/api/v1/portail/statistiques-visites";

  /* ---------- Pictogrammes Lucide ---------- */
  function renderIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      window.lucide.createIcons();
    }
  }
  renderIcons();
  // Si le CDN charge après le DOM, on réessaie une fois le script chargé.
  window.addEventListener("load", renderIcons);

  /* ---------- Menu mobile ---------- */
  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("main-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") nav.classList.remove("open");
    });
  }



  /* ---------- Bannière cookies ---------- */
  // Affichée en bas à gauche tant que le visiteur n'a pas choisi
  // (accepter / refuser). Le choix est conservé en localStorage
  // (clé xora-cookies-choix). Le site n'utilise aucun cookie
  // publicitaire ni de suivi : voir politique-cookies.html.
  // Pendant son affichage, les éléments flottants du bas de page
  // (WhatsApp, compteur) sont remontés (classe sur <body>).
  (function banniereCookies() {
    var CLE = "xora-cookies-choix";
    var dejaChoisi = false;
    try { dejaChoisi = !!(window.localStorage && window.localStorage.getItem(CLE)); }
    catch (e) { dejaChoisi = false; }
    if (dejaChoisi) return;
    var banniere = document.createElement("div");
    banniere.className = "cookies-banniere";
    banniere.setAttribute("role", "dialog");
    banniere.setAttribute("aria-label", "Informations sur les cookies");
    banniere.innerHTML =
      "<p><strong>Nous utilisons des cookies.</strong> XORA utilise uniquement des cookies techniques : votre choix ici, et le comptage anonyme des visites par pays. Aucun cookie publicitaire, aucun suivi. <a href=\"politique-cookies.html\">En savoir plus</a></p>" +
      "<div class=\"cookies-actions\">" +
        "<button type=\"button\" class=\"btn btn-gold btn-sm\" data-cookies-accepter>Accepter</button>" +
        "<button type=\"button\" class=\"btn btn-outline btn-sm\" data-cookies-refuser>Refuser</button>" +
      "</div>";
    function enregistrer(choix) {
      try { if (window.localStorage) window.localStorage.setItem(CLE, choix); } catch (e) { /* ignore */ }
      if (document.body) document.body.classList.remove("cookies-banniere-visible");
      if (banniere.parentNode) banniere.parentNode.removeChild(banniere);
    }
    var btnAccepter = banniere.querySelector("[data-cookies-accepter]");
    var btnRefuser = banniere.querySelector("[data-cookies-refuser]");
    if (btnAccepter) btnAccepter.addEventListener("click", function () { enregistrer("accepte"); });
    if (btnRefuser) btnRefuser.addEventListener("click", function () { enregistrer("refuse"); });
    if (document.body) document.body.classList.add("cookies-banniere-visible");
    document.body.appendChild(banniere);
  })();

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatPrix(valeur) {
    if (valeur == null || isNaN(Number(valeur))) return null;
    return Number(valeur).toLocaleString("fr-FR") + " FCFA";
  }

  /* ---------- Plans : repli = valeurs du seed en base ---------- */
  // Utilisé UNIQUEMENT si l'API est injoignable. Ces valeurs sont
  // identiques au seed des plans en base (Gratuit / Starter / Pro).
  var FALLBACK_PLANS = [
    {
      id: null, nom: "Gratuit", description: "Pour découvrir XORA et gérer une petite association.",
      prixMensuelXAF: 0, prixAnnuelXAF: 0, plafondMembres: 20, essaiJours: 0,
      modulesInclus: ["Membres", "Tontines", "Cotisations", "Fonctionnement", "Assurance", "Trésorerie"],
      options: []
    },
    {
      id: null, nom: "Starter", description: "Pour les associations actives, avec réunions, prêts et entraide.",
      prixMensuelXAF: 10000, prixAnnuelXAF: 100000, plafondMembres: 100, essaiJours: 30,
      modulesInclus: ["Membres", "Tontines", "Cotisations", "Fonctionnement", "Assurance", "Trésorerie", "Entraide", "Charges", "Prêts", "Réunions"],
      options: []
    },
    {
      id: null, nom: "Pro", description: "Pour les grandes associations qui veulent tout, avec un accompagnement prioritaire.",
      prixMensuelXAF: 25000, prixAnnuelXAF: 250000, plafondMembres: null, essaiJours: 0,
      modulesInclus: ["Membres", "Tontines", "Cotisations", "Fonctionnement", "Assurance", "Trésorerie", "Entraide", "Charges", "Prêts", "Réunions"],
      options: ["Assistant IA pour les comptes rendus", "Vitrine publique de l'association", "Support prioritaire"]
    }
  ];

  /* ---------- Libellés des modules (noms stockés en base) ---------- */
  var MODULE_LABELS = {
    "Membres": "Membres", "Tontines": "Tontines", "Cotisations": "Cotisations",
    "Fonctionnement": "Fonctionnement", "Assurance": "Assurance",
    "Tresorerie": "Trésorerie", "Trésorerie": "Trésorerie",
    "Entraide": "Entraide", "Charges": "Charges",
    "Prets": "Prêts", "Prêts": "Prêts",
    "Reunions": "Réunions", "Réunions": "Réunions",
    "Dons": "Dons", "Aides": "Aides", "Documents": "Documents",
    "Sanctions": "Sanctions", "Messagerie": "Messagerie"
  };

  function humaniserModule(code) {
    if (MODULE_LABELS[code]) return MODULE_LABELS[code];
    return String(code).replace(/([a-z])([A-Z])/g, "$1 $2");
  }

  // Options paramétrables du plan (OptionsJson en base) : clés connues
  // + repli générique lisible pour les clés inconnues.
  var OPTION_LABELS = {
    "vitrine": "Vitrine publique de l'association",
    "vitrinePublique": "Vitrine publique de l'association",
    "supportPrioritaire": "Support prioritaire",
    "ia": "Assistant IA pour les comptes rendus",
    "assistantIA": "Assistant IA pour les comptes rendus"
  };

  function optionsDuPlan(plan) {
    var out = [];
    if (plan.options && plan.options.length) return plan.options.slice();
    var raw = plan.optionsJson;
    if (!raw) return out;
    try {
      var obj = JSON.parse(raw);
      if (Array.isArray(obj)) return obj.map(humaniserModule);
      Object.keys(obj).forEach(function (k) {
        if (obj[k]) out.push(OPTION_LABELS[k] || humaniserModule(k));
      });
    } catch (e) { /* OptionsJson libre : ignoré si illisible */ }
    return out;
  }

  function normaliserPlan(p) {
    // L'API renvoie du camelCase (JsonSerializerDefaults.Web) ; on
    // accepte aussi les autres casses par sécurité.
    function pick() {
      for (var i = 0; i < arguments.length; i++) {
        if (p[arguments[i]] !== undefined) return p[arguments[i]];
      }
      return undefined;
    }
    return {
      id: pick("id", "Id") || null,
      nom: pick("nom", "Nom") || "Plan",
      description: pick("description", "Description") || "",
      prixMensuelXAF: pick("prixMensuelXAF", "PrixMensuelXAF", "prixMensuel", "PrixMensuel"),
      prixAnnuelXAF: pick("prixAnnuelXAF", "PrixAnnuelXAF", "prixAnnuel", "PrixAnnuel"),
      plafondMembres: pick("plafondMembres", "PlafondMembres"),
      essaiJours: Number(pick("essaiJours", "EssaiJours") || 0),
      modulesInclus: pick("modulesInclus", "ModulesInclus") || [],
      optionsJson: pick("optionsJson", "OptionsJson") || null,
      options: []
    };
  }

  var plansCache = null;      // plans normalisés (API ou repli)
  var plansDeSecours = false; // vrai si le repli est affiché
  var plansPromise = null;

  function chargerPlans() {
    if (plansPromise) return plansPromise;
    plansPromise = new Promise(function (resolve) {
      var controleur = null;
      var delai = null;
      try {
        controleur = new AbortController();
        delai = setTimeout(function () { controleur.abort(); }, 8000);
      } catch (e) { /* AbortController indisponible : pas de délai */ }
      fetch(PLANS_URL, { headers: { "Accept": "application/json" }, signal: controleur ? controleur.signal : undefined })
        .then(function (reponse) {
          if (!reponse.ok) throw new Error("HTTP " + reponse.status);
          return reponse.json();
        })
        .then(function (donnees) {
          var liste = Array.isArray(donnees) ? donnees : (donnees.items || donnees.data || donnees.plans || []);
          if (!Array.isArray(liste) || !liste.length) throw new Error("Aucun plan reçu");
          plansCache = liste.map(normaliserPlan).sort(function (a, b) {
            var pa = a.prixMensuelXAF == null ? Infinity : Number(a.prixMensuelXAF);
            var pb = b.prixMensuelXAF == null ? Infinity : Number(b.prixMensuelXAF);
            return pa - pb || String(a.nom).localeCompare(String(b.nom));
          });
          plansDeSecours = false;
          resolve(plansCache);
        })
        .catch(function () {
          plansCache = FALLBACK_PLANS.map(function (p) { return Object.assign({}, p, { modulesInclus: p.modulesInclus.slice(), options: p.options.slice() }); });
          plansDeSecours = true;
          resolve(plansCache);
        })
        .finally(function () { if (delai) clearTimeout(delai); });
    });
    return plansPromise;
  }

  function slugPlan(plan) {
    return String(plan.nom).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-");
  }

  function refPlan(plan) {
    // Référence stable pour les liens ?plan= : l'id quand l'API en
    // fournit un, sinon le nom (mode repli).
    return plan.id ? String(plan.id) : slugPlan(plan);
  }

  function trouverPlan(ref) {
    if (!plansCache || !ref) return null;
    ref = String(ref).toLowerCase();
    for (var i = 0; i < plansCache.length; i++) {
      var p = plansCache[i];
      if ((p.id && String(p.id).toLowerCase() === ref) || slugPlan(p) === ref || String(p.nom).toLowerCase() === ref) return p;
    }
    return null;
  }

  /* ---------- Rendu des cartes de tarifs ---------- */
  function cartePlan(plan, annuel, index) {
    var mensuel = formatPrix(plan.prixMensuelXAF);
    var annuelPrix = formatPrix(plan.prixAnnuelXAF);
    var prixAffiche, note, suffixe;
    if (annuel) {
      prixAffiche = annuelPrix || mensuel;
      note = annuelPrix ? "Facturé " + annuelPrix + " par an" : (mensuel ? "Facturé mensuellement" : "");
      suffixe = annuelPrix ? "" : " <small>/ mois</small>";
    } else {
      prixAffiche = mensuel || annuelPrix;
      note = mensuel ? (Number(plan.prixMensuelXAF) === 0 ? "Pour toujours" : "Facturé mensuellement") : "";
      suffixe = prixAffiche ? " <small>/ mois</small>" : "";
    }
    if (!prixAffiche) {
      prixAffiche = "Prix à confirmer";
      note = "Contactez-nous pour ce plan.";
      suffixe = "";
    }
    var plafond = plan.plafondMembres == null
      ? "Membres illimités"
      : "Jusqu'à " + plan.plafondMembres + " membres";
    var essai = plan.essaiJours > 0
      ? ' · <span class="trial">Essai gratuit ' + plan.essaiJours + ' jours</span>' : "";
    var features = plan.modulesInclus.map(function (m) {
      return '<li><i data-lucide="check"></i> ' + escapeHtml(humaniserModule(m)) + "</li>";
    }).join("");
    optionsDuPlan(plan).forEach(function (opt) {
      features += '<li><i data-lucide="check"></i> ' + escapeHtml(opt) + "</li>";
    });
    var nomLower = String(plan.nom).toLowerCase();
    var populaire = nomLower.indexOf("starter") !== -1 || (plansCache.length > 1 && index === 1);
    var cls = "card price-card" + (populaire ? " popular" : "") + (nomLower.indexOf("pro") !== -1 ? " pro" : "");
    var btnCls = populaire ? "btn btn-primary btn-block" : (nomLower.indexOf("pro") !== -1 ? "btn btn-gold btn-block" : "btn btn-outline btn-block");
    var btnLabel = plan.essaiJours > 0 ? "Essayer " + escapeHtml(plan.nom) + " " + plan.essaiJours + " jours" : "Choisir " + escapeHtml(plan.nom);
    var cta = (mensuel || annuelPrix)
      ? '<a class="' + btnCls + '" href="abonnement.html?plan=' + encodeURIComponent(refPlan(plan)) + '">' + btnLabel + "</a>"
      : '<a class="' + btnCls + '" href="abonnement.html?plan=' + encodeURIComponent(refPlan(plan)) + '">Demander ce plan</a>';
    return '<article class="' + cls + '">' +
      "<h3>" + escapeHtml(plan.nom) + "</h3>" +
      '<p class="price">' + escapeHtml(prixAffiche) + suffixe + "</p>" +
      '<p class="price-note">' + escapeHtml(note) + "</p>" +
      '<p class="muted">' + escapeHtml(plafond) + essai + "</p>" +
      (plan.description ? '<p class="muted">' + escapeHtml(plan.description) + "</p>" : "") +
      '<ul class="price-features">' + features + "</ul>" + cta +
      "</article>";
  }

  function afficherNoteSource() {
    var notes = document.querySelectorAll("[data-plans-source-note]");
    notes.forEach(function (el) {
      el.style.display = plansDeSecours ? "" : "none";
    });
  }

  function rendreTarifs() {
    var conteneurs = document.querySelectorAll("[data-plans]");
    if (!conteneurs.length) return;
    var annuel = false;
    var bascule = document.getElementById("billing-switch");
    if (bascule) annuel = bascule.checked;
    chargerPlans().then(function (plans) {
      conteneurs.forEach(function (el) {
        el.innerHTML = plans.map(function (p, i) { return cartePlan(p, annuel, i); }).join("");
      });
      afficherNoteSource();
      renderIcons();
    });
  }

  /* ---------- Bascule Mensuel / Annuel ---------- */
  var billingSwitch = document.getElementById("billing-switch");
  var monthlyLabel = document.getElementById("label-monthly");
  var annualLabel = document.getElementById("label-annual");
  function majLabelsBascule() {
    if (!billingSwitch) return;
    var annuel = billingSwitch.checked;
    if (monthlyLabel) monthlyLabel.style.color = annuel ? "" : "var(--violet)";
    if (annualLabel) annualLabel.style.color = annuel ? "var(--violet)" : "";
  }
  if (billingSwitch) {
    billingSwitch.addEventListener("change", function () {
      majLabelsBascule();
      rendreTarifs();
    });
    majLabelsBascule();
  }
  rendreTarifs();

  /* ---------- Beacon de visite (compteur de vues) ---------- */
  // POST /api/v1/portail/visite au chargement, fire-and-forget : un
  // échec réseau ne bloque jamais l'affichage. Une seule fois par
  // session et par page (marqueur sessionStorage posé après le succès
  // du POST, pour retenter au chargement suivant en cas d'échec) ; le
  // serveur déduplique de toute façon à 1 visite / IP / jour et ne
  // conserve jamais l'IP en clair (le pays seul est dérivé de l'IP,
  // cf. confidentialite.html).
  function nomPageCourante() {
    var chemin = window.location.pathname || "/";
    var base = chemin.split("/").pop() || "index.html";
    var nom = base.replace(/\.html?$/i, "").replace(/[^a-z0-9_-]/gi, "") || "index";
    return nom.toLowerCase();
  }

  function envoyerVisite() {
    var page = nomPageCourante();
    var cle = "xora-visite:" + page;
    try {
      if (window.sessionStorage && window.sessionStorage.getItem(cle)) return;
    } catch (e) { /* sessionStorage indisponible : on envoie quand même */ }
    // Le marqueur n'est posé qu'après le succès du POST : si l'envoi
    // échoue (API en redéploiement, réseau coupé), le chargement suivant
    // retentera au lieu de ne jamais renvoyer la visite.
    function marquerEnvoye() {
      try {
        if (window.sessionStorage) window.sessionStorage.setItem(cle, "1");
      } catch (e) { /* ignore */ }
    }
    try {
      fetch(VISITE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ page: page }),
        keepalive: true
      }).then(function (reponse) {
        if (reponse && reponse.ok) marquerEnvoye();
      }).catch(function () { /* fire-and-forget : échec silencieux, nouvelle tentative au prochain chargement */ });
    } catch (e) { /* fetch indisponible : rien à faire */ }
  }
  envoyerVisite();

  /* ---------- Statistiques partenaires + vues (accueil) ---------- */
  // Même modèle que chargerPlans() : fetch avec délai de 8 s, repli
  // gracieux = bloc masqué, JAMAIS de chiffres en dur.
  function fetchJsonAvecDelai(url) {
    return new Promise(function (resolve, reject) {
      var controleur = null;
      var delai = null;
      try {
        controleur = new AbortController();
        delai = setTimeout(function () { controleur.abort(); }, 8000);
      } catch (e) { /* AbortController indisponible : pas de délai */ }
      fetch(url, { headers: { "Accept": "application/json" }, signal: controleur ? controleur.signal : undefined })
        .then(function (reponse) {
          if (!reponse.ok) throw new Error("HTTP " + reponse.status);
          return reponse.json();
        })
        .then(resolve, reject)
        .finally(function () { if (delai) clearTimeout(delai); });
    });
  }

  function pickChamp(obj) {
    for (var i = 1; i < arguments.length; i++) {
      if (obj && obj[arguments[i]] !== undefined && obj[arguments[i]] !== null) return obj[arguments[i]];
    }
    return undefined;
  }

  function normaliserStatsPartenaires(d) {
    if (!d || typeof d !== "object") return null;
    var nbAsso = Number(pickChamp(d, "nbAssociationsPartenaires", "NbAssociationsPartenaires"));
    var nbMembres = Number(pickChamp(d, "nbMembresTotal", "NbMembresTotal"));
    if (isNaN(nbAsso) || isNaN(nbMembres)) return null;
    var derniere = pickChamp(d, "derniereAssociation", "DerniereAssociation") || null;
    var nomDerniere = null, dateDerniere = null;
    if (derniere && typeof derniere === "object") {
      nomDerniere = pickChamp(derniere, "nom", "Nom") || null;
      dateDerniere = pickChamp(derniere, "dateAdhesion", "DateAdhesion") || null;
    }
    return { nbAssociations: nbAsso, nbMembres: nbMembres, derniereNom: nomDerniere, derniereDate: dateDerniere };
  }

  function normaliserStatsVisites(d) {
    if (!d || typeof d !== "object") return null;
    var total = Number(pickChamp(d, "total", "Total"));
    if (isNaN(total)) return null;
    var parPays = pickChamp(d, "parPays", "ParPays") || [];
    if (!Array.isArray(parPays)) parPays = [];
    return {
      total: total,
      parPays: parPays.map(function (e) {
        return {
          pays: String(pickChamp(e, "pays", "Pays") || ""),
          vues: Number(pickChamp(e, "vues", "Vues", "total", "Total") || 0)
        };
      }).filter(function (e) { return e.pays && e.vues > 0; })
    };
  }

  function formaterNombre(n) {
    try { return Number(n).toLocaleString("fr-FR"); }
    catch (e) { return String(n); }
  }

  function pluriel(n, singulier, pluriel) {
    // Accord singulier/pluriel : 1 → singulier, 0 ou 2 et plus → pluriel.
    return Number(n) === 1 ? singulier : pluriel;
  }

  function formaterDateFr(iso) {
    if (!iso) return "";
    // Date calendaire : parser année/mois/jour en composantes locales
    // pour éviter le décalage d'un jour (new Date("2026-11-24") = minuit
    // UTC, affiché 23 novembre à Toronto).
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    var d = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      : new Date(iso);
    if (isNaN(d.getTime())) return "";
    try { return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return iso; }
  }

  function nomPays(code) {
    // Nom lisible du pays à partir du code ISO (affichage seulement,
    // aucune donnée en dur) ; repli = code brut.
    try {
      if (window.Intl && Intl.DisplayNames) {
        var noms = new Intl.DisplayNames(["fr"], { type: "region" });
        return noms.of(String(code).toUpperCase()) || code;
      }
    } catch (e) { /* ignore */ }
    return code;
  }

  function afficherPartenaires() {
    var section = document.querySelector("[data-partenaires-section]");
    if (!section) return;
    // La section est masquée par défaut (attribut hidden) : elle ne
    // s'affiche que si l'API répond avec des données valides.
    fetchJsonAvecDelai(STATS_URL)
      .then(function (donnees) { return normaliserStatsPartenaires(donnees); })
      .then(function (stats) {
        if (!stats) { section.remove(); return; }
        var elAsso = document.querySelector("[data-partenaires-nb-associations]");
        var elMembres = document.querySelector("[data-partenaires-nb-membres]");
        var elAssoLabel = document.querySelector("[data-partenaires-nb-associations-label]");
        var elMembresLabel = document.querySelector("[data-partenaires-nb-membres-label]");
        var elBienvenue = document.querySelector("[data-partenaires-bienvenue]");
        if (elAsso) elAsso.textContent = formaterNombre(stats.nbAssociations);
        if (elMembres) elMembres.textContent = formaterNombre(stats.nbMembres);
        if (elAssoLabel) elAssoLabel.textContent = pluriel(stats.nbAssociations, "association partenaire", "associations partenaires");
        if (elMembresLabel) elMembresLabel.textContent = pluriel(stats.nbMembres, "membre au total", "membres au total");
        if (elBienvenue) {
          if (stats.derniereNom) {
            // Texte de bienvenue statique côté site ; seul le nom vient
            // de l'API (décision utilisateur : nom public).
            elBienvenue.textContent = "Bienvenue à " + stats.derniereNom + " !";
            var elDate = document.querySelector("[data-partenaires-derniere-date]");
            if (elDate) {
              var dateTxt = formaterDateFr(stats.derniereDate);
              elDate.textContent = dateTxt ? "Dernière association à nous rejoindre — " + dateTxt : "Dernière association à nous rejoindre";
            }
          } else {
            elBienvenue.textContent = "";
            var bloc = document.querySelector("[data-partenaires-derniere]");
            if (bloc) bloc.style.display = "none";
          }
        }
        // Bandeau dynamique (accueil) : titre, texte et bouton = dernière
        // association ; chiffres = plateforme uniquement (jamais les
        // statistiques de l'association, jamais de nom de président).
        var bandTitre = document.querySelector("[data-band-titre]");
        var bandTexte = document.querySelector("[data-band-texte]");
        var bandCta = document.querySelector("[data-band-cta]");
        if (stats.derniereNom) {
          if (bandTitre) bandTitre.textContent = "Bienvenue à " + stats.derniereNom + " !";
          if (bandTexte) {
            var dateTxt = formaterDateFr(stats.derniereDate);
            bandTexte.textContent = dateTxt
              ? "Dernière association à avoir rejoint XORA, le " + dateTxt + ". Comme elle, gérez tontines, réunions, entraide, assurance et paiements Mobile Money dans un seul endroit."
              : "Dernière association à avoir rejoint XORA. Comme elle, gérez tontines, réunions, entraide, assurance et paiements Mobile Money dans un seul endroit.";
          }
          if (bandCta) bandCta.textContent = "Rejoindre XORA comme " + stats.derniereNom;
        }
        var b1 = document.querySelector("[data-band-stat1]");
        var b1l = document.querySelector("[data-band-stat1-label]");
        var b2 = document.querySelector("[data-band-stat2]");
        var b2l = document.querySelector("[data-band-stat2-label]");
        if (b1) b1.textContent = formaterNombre(stats.nbAssociations);
        if (b1l) b1l.textContent = pluriel(stats.nbAssociations, "association partenaire", "associations partenaires");
        if (b2) b2.textContent = formaterNombre(stats.nbMembres);
        if (b2l) b2l.textContent = pluriel(stats.nbMembres, "membre au total", "membres au total");
        section.hidden = false;
        renderIcons();
      })
      .catch(function () { section.remove(); });
  }
  afficherPartenaires();

  function afficherCompteurVues() {
    // Pastille flottante discrète en bas à droite, juste au-dessus du
    // bouton WhatsApp (toutes les pages). Le total seul est affiché ;
    // un clic déplie le détail (top pays + note de confidentialité).
    // Créée masquée : elle ne s'affiche que si l'API répond.
    var flottant = document.createElement("div");
    flottant.className = "visites-flottant";
    flottant.hidden = true;
    flottant.innerHTML =
      '<button type="button" class="visites-pastille" aria-expanded="false" aria-controls="visites-detail">' +
        '<i data-lucide="eye"></i> <b data-visites-total>—</b>&nbsp;<span data-visites-label>visites</span>' +
      "</button>" +
      '<div class="visites-detail" id="visites-detail" hidden>' +
        '<p class="visites-detail-titre">Visites du site</p>' +
        '<ul class="visites-pays" data-visites-pays></ul>' +
        '<p class="visites-note">Visites comptées de façon anonyme — pays uniquement, une visite par jour maximum. Voir notre <a href="confidentialite.html">politique de confidentialité</a>.</p>' +
      "</div>";
    document.body.appendChild(flottant);
    var pastille = flottant.querySelector(".visites-pastille");
    var detail = flottant.querySelector(".visites-detail");
    if (pastille && detail) {
      pastille.addEventListener("click", function () {
        var ouvert = detail.hidden;
        detail.hidden = !ouvert;
        pastille.setAttribute("aria-expanded", ouvert ? "true" : "false");
      });
    }
    fetchJsonAvecDelai(STATS_VISITES_URL)
      .then(function (donnees) { return normaliserStatsVisites(donnees); })
      .then(function (stats) {
        if (!stats) { flottant.remove(); return; }
        var elTotal = flottant.querySelector("[data-visites-total]");
        if (elTotal) elTotal.textContent = formaterNombre(stats.total);
        var elTotalLabel = flottant.querySelector("[data-visites-label]");
        if (elTotalLabel) elTotalLabel.textContent = pluriel(stats.total, "visite", "visites");
        var liste = flottant.querySelector("[data-visites-pays]");
        if (liste) {
          var top = stats.parPays.slice().sort(function (a, b) { return b.vues - a.vues; }).slice(0, 3);
          if (!top.length) { liste.innerHTML = ""; }
          else {
            liste.innerHTML = top.map(function (e) {
              return "<li><span>" + escapeHtml(nomPays(e.pays)) + "</span><b>" + escapeHtml(formaterNombre(e.vues)) + " vue" + (e.vues > 1 ? "s" : "") + "</b></li>";
            }).join("");
          }
        }
        // 3e chiffre du bandeau dynamique (accueil) : total des visites.
        var b3 = document.querySelector("[data-band-stat3]");
        var b3l = document.querySelector("[data-band-stat3-label]");
        if (b3) b3.textContent = formaterNombre(stats.total);
        if (b3l) b3l.textContent = pluriel(stats.total, "visite du site", "visites du site");
        flottant.hidden = false;
        renderIcons();
      })
      .catch(function () { flottant.remove(); });
  }
  afficherCompteurVues();

  /* ---------- Publicité flottante (accueil) ---------- */
  // Bannière LWS 229 en flottant à gauche, visible uniquement entre la
  // section Fonctionnalités et la section Tarifs. Le bouton × la ferme
  // pour la session (sessionStorage). Masquée par défaut dans le HTML.
  var pubFlottante = document.getElementById("pub-flottante");
  if (pubFlottante) {
    var pubFermee = false;
    try { pubFermee = window.sessionStorage.getItem("xora-pub-fermee") === "1"; } catch (e) {}
    var pubBoutonFermer = pubFlottante.querySelector(".pub-fermer");
    if (pubBoutonFermer) {
      pubBoutonFermer.addEventListener("click", function () {
        pubFlottante.hidden = true;
        pubFermee = true;
        try { window.sessionStorage.setItem("xora-pub-fermee", "1"); } catch (e) {}
      });
    }
    var sectionFonctionnalites = document.getElementById("fonctionnalites");
    var sectionTarifs = document.getElementById("tarifs");
    function majPubFlottante() {
      if (pubFermee || !sectionFonctionnalites || !sectionTarifs) { pubFlottante.hidden = true; return; }
      var hautFonctionnalites = sectionFonctionnalites.getBoundingClientRect().top;
      var hautTarifs = sectionTarifs.getBoundingClientRect().top;
      // Visible une fois la section Fonctionnalités bien dans la fenêtre
      // (seuil 80 %), cachée dès que la section Tarifs l'est aussi.
      var seuil = window.innerHeight * 0.8;
      pubFlottante.hidden = !(hautFonctionnalites < seuil && hautTarifs >= seuil);
    }
    window.addEventListener("scroll", majPubFlottante, { passive: true });
    window.addEventListener("resize", majPubFlottante);
    majPubFlottante();
  }


  /* ---------- Formulaire de contact ---------- */
  // Envoi réel vers POST /api/v1/portail/contact (déjà live côté
  // plateforme ; les messages arrivent dans le menu « Messages de
  // contact » de l'espace super-admin). Même protection que
  // l'abonnement : ALTCHA + honeypot + temps minimum. Le bloc est
  // placé avant le formulaire d'abonnement car le script s'arrête
  // plus bas si ce dernier est absent de la page.
  var contactForm = document.getElementById("contact-form");
  if (contactForm) {
    var contactChargeLe = Date.now();
    var widgetAltchaContact = document.getElementById("altcha-contact");
    var captchaContact = { dispo: false, verifie: false, payload: null };

    function hexContact(octets) {
      var hex = "";
      try {
        var buf = new Uint8Array(octets);
        window.crypto.getRandomValues(buf);
        for (var i = 0; i < buf.length; i++) hex += ("0" + buf[i].toString(16)).slice(-2);
      } catch (e) {
        for (var j = 0; j < octets; j++) hex += ("0" + Math.floor(Math.random() * 256).toString(16)).slice(-2);
      }
      return hex;
    }

    // Défi ALTCHA v3 non signé (même forme que createChallenge sans
    // secret HMAC) : SHA-256, préfixe « 00 », coût 10000.
    function defiContact() {
      return {
        parameters: {
          algorithm: "SHA-256",
          nonce: hexContact(16),
          salt: hexContact(16),
          cost: 10000,
          keyLength: 32,
          keyPrefix: "00",
          expiresAt: Math.floor(Date.now() / 1000) + 600
        }
      };
    }

    function configurerAltchaContact() {
      if (!widgetAltchaContact || typeof widgetAltchaContact.configure !== "function") return;
      widgetAltchaContact.configure({ challenge: defiContact(), language: "fr", auto: "off", type: "checkbox" });
      captchaContact.dispo = true;
    }

    if (widgetAltchaContact) {
      widgetAltchaContact.addEventListener("statechange", function (ev) {
        captchaContact.verifie = ev.detail && ev.detail.state === "verified";
        if (captchaContact.verifie) {
          var champ = contactForm.querySelector('input[name="altcha"]');
          if (champ && champ.value) captchaContact.payload = champ.value;
        }
      });
      widgetAltchaContact.addEventListener("verified", function (ev) {
        captchaContact.verifie = true;
        if (ev.detail && ev.detail.payload) captchaContact.payload = ev.detail.payload;
      });
      widgetAltchaContact.addEventListener("load", function () { if (!captchaContact.dispo) configurerAltchaContact(); });
      if (window.customElements && window.customElements.whenDefined) {
        window.customElements.whenDefined("altcha-widget").then(configurerAltchaContact);
      } else {
        configurerAltchaContact();
      }
    }

    var contactBtn = contactForm.querySelector('button[type="submit"]');
    var contactOk = document.getElementById("contact-success");
    var contactErr = document.getElementById("contact-error");
    var contactErrText = document.getElementById("contact-error-text");

    function afficherErreurContact(message) {
      if (contactErr) {
        if (contactErrText) contactErrText.textContent = message;
        contactErr.classList.add("visible");
        contactErr.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        alert(message);
      }
    }

    contactForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (contactErr) contactErr.classList.remove("visible");
      if (!contactForm.reportValidity || contactForm.reportValidity()) { /* champs requis OK */ }
      else {
        var etatCaptcha = null;
        try { etatCaptcha = widgetAltchaContact && widgetAltchaContact.getState ? widgetAltchaContact.getState() : null; } catch (err) { /* ignore */ }
        if (etatCaptcha === "verifying") {
          afficherErreurContact("Vérification anti-robot en cours, veuillez patienter quelques secondes puis renvoyer votre message.");
        } else if (captchaContact.dispo && !captchaContact.verifie) {
          afficherErreurContact("Vérification anti-robot : veuillez cocher la case « Je ne suis pas un robot » avant d'envoyer votre message.");
        }
        return;
      }

      // --- Contrôles anti-robot (avant l'envoi) ---
      var piege = contactForm.querySelector("#siteweb-contact");
      if (piege && piege.value.trim() !== "") {
        afficherErreurContact("Votre message n'a pas pu être envoyé. Si vous êtes un humain, écrivez-nous à contact@lexora-inc.com.");
        return;
      }
      if (Date.now() - contactChargeLe < 4000) {
        afficherErreurContact("Veuillez patienter quelques secondes avant d'envoyer le formulaire.");
        return;
      }
      if (captchaContact.dispo && !captchaContact.verifie) {
        afficherErreurContact("Vérification anti-robot : veuillez cocher la case « Je ne suis pas un robot » avant d'envoyer votre message.");
        return;
      }

      var messageContact = {
        nom: contactForm.nom.value.trim(),
        email: contactForm.email.value.trim(),
        message: contactForm.message.value.trim()
      };
      // Payload ALTCHA (vérification serveur à venir) : lu dans le champ
      // caché créé par le widget, ou gardé depuis l'évènement « verified ».
      var champAltcha = contactForm.querySelector('input[name="altcha"]');
      if (champAltcha && champAltcha.value) messageContact.altcha = champAltcha.value;
      else if (captchaContact.payload) messageContact.altcha = captchaContact.payload;

      if (contactBtn) { contactBtn.disabled = true; contactBtn.textContent = "Envoi en cours…"; }

      fetch(CONTACT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(messageContact)
      })
        .then(function (reponse) {
          if (!reponse.ok) {
            return reponse.json().catch(function () { return null; }).then(function (corps) {
              var detail = corps && (corps.detail || corps.title || corps.message);
              throw new Error(detail || ("La plateforme a refusé le message (HTTP " + reponse.status + ")."));
            });
          }
          return reponse.json().catch(function () { return {}; });
        })
        .then(function () {
          contactForm.style.display = "none";
          if (contactOk) {
            contactOk.classList.add("visible");
            contactOk.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          renderIcons();
        })
        .catch(function (err) {
          afficherErreurContact("Votre message n'a pas pu être envoyé : " + err.message +
            " Vos informations sont conservées dans ce formulaire — réessayez dans quelques minutes ou écrivez-nous à contact@lexora-inc.com.");
          if (widgetAltchaContact && typeof widgetAltchaContact.reset === "function") {
            widgetAltchaContact.reset();
            captchaContact.verifie = false;
            captchaContact.payload = null;
            configurerAltchaContact();
          }
        })
        .finally(function () {
          if (contactBtn) {
            contactBtn.disabled = false;
            contactBtn.textContent = "Envoyer mon message";
          }
        });
    });
  }

  /* ---------- Formulaire d'abonnement ---------- */
  var form = document.getElementById("subscribe-form");
  if (!form) return;

  /* ----- Protection anti-robot : ALTCHA + honeypot + temps minimum ----- */
  // ALTCHA 3.7.0 (MIT, open source, sans suivi) : le navigateur résout une
  // preuve de travail SHA-256 en arrière-plan quand l'utilisateur coche la
  // case. Le défi est généré ici, côté site, en attendant que la plateforme
  // fournisse son propre défi signé et vérifie la solution côté serveur
  // (petite évolution API à planifier : GET /api/v1/portail/captcha/
  // challenge + vérification HMAC avec altcha-lib-dotnet). En attendant,
  // le widget bloque déjà les robots qui remplissent le formulaire dans un
  // navigateur ; le payload « altcha » est transmis dans la demande pour
  // la future vérification serveur. Si le script ALTCHA ne charge pas
  // (CDN indisponible, contexte non sécurisé), le formulaire reste
  // utilisable : honeypot et temps minimum s'appliquent toujours.
  var formChargeLe = Date.now();
  var widgetAltcha = document.getElementById("altcha");
  var captchaEtat = { dispo: false, verifie: false, payload: null };

  function hexAleatoire(octets) {
    var hex = "";
    try {
      var buf = new Uint8Array(octets);
      window.crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length; i++) hex += ("0" + buf[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < octets; j++) hex += ("0" + Math.floor(Math.random() * 256).toString(16)).slice(-2);
    }
    return hex;
  }

  // Défi ALTCHA v3 non signé (même forme que createChallenge sans secret
  // HMAC) : SHA-256, préfixe « 00 » (~256 essais attendus), coût 10000.
  function genererDefi() {
    return {
      parameters: {
        algorithm: "SHA-256",
        nonce: hexAleatoire(16),
        salt: hexAleatoire(16),
        cost: 10000,
        keyLength: 32,
        keyPrefix: "00",
        expiresAt: Math.floor(Date.now() / 1000) + 600
      }
    };
  }

  function configurerAltcha() {
    if (!widgetAltcha || typeof widgetAltcha.configure !== "function") return;
    widgetAltcha.configure({ challenge: genererDefi(), language: "fr", auto: "off", type: "checkbox" });
    captchaEtat.dispo = true;
  }

  if (widgetAltcha) {
    widgetAltcha.addEventListener("statechange", function (ev) {
      captchaEtat.verifie = ev.detail && ev.detail.state === "verified";
      if (captchaEtat.verifie) {
        var champ = form.querySelector('input[name="altcha"]');
        if (champ && champ.value) captchaEtat.payload = champ.value;
      }
    });
    widgetAltcha.addEventListener("verified", function (ev) {
      captchaEtat.verifie = true;
      if (ev.detail && ev.detail.payload) captchaEtat.payload = ev.detail.payload;
    });
    widgetAltcha.addEventListener("load", function () { if (!captchaEtat.dispo) configurerAltcha(); });
    if (window.customElements && window.customElements.whenDefined) {
      window.customElements.whenDefined("altcha-widget").then(configurerAltcha);
    } else {
      configurerAltcha();
    }
  }

  var params = new URLSearchParams(window.location.search);
  var planParam = (params.get("plan") || "").toLowerCase();
  var picker = form.querySelector(".plan-picker");
  var submitBtn = form.querySelector('button[type="submit"]');
  var planChoisi = null;

  function construirePicker(plans) {
    if (!picker) return;
    picker.innerHTML = plans.map(function (plan, i) {
      var ref = refPlan(plan);
      var mensuel = formatPrix(plan.prixMensuelXAF);
      var detail = mensuel
        ? mensuel + " / mois · " + (plan.plafondMembres == null ? "illimité" : "jusqu'à " + plan.plafondMembres + " membres")
        : "Prix à confirmer";
      if (plan.essaiJours > 0) detail += " · essai " + plan.essaiJours + " jours";
      return '<div class="plan-option">' +
        '<input type="radio" id="plan-' + escapeHtml(ref) + '" name="plan" value="' + escapeHtml(ref) + '"' + (i === 0 ? " checked" : "") + ">" +
        '<label for="plan-' + escapeHtml(ref) + '">' + escapeHtml(plan.nom) +
        "<span>" + escapeHtml(detail) + "</span></label></div>";
    }).join("");
    preselectionnerPlan(plans);
  }

  function preselectionnerPlan(plans) {
    if (!planParam) return;
    var plan = trouverPlan(planParam);
    if (!plan) return;
    planChoisi = plan;
    // Comparaison directe sur .value : pas de sélecteur CSS ici, car
    // un id de plan (GUID) commencerait par un chiffre et CSS.escape
    // le rendrait introuvable dans un sélecteur d'attribut.
    var radios = form.querySelectorAll('input[name="plan"]');
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].value === refPlan(plan)) { radios[i].checked = true; break; }
    }
    var planTitle = document.getElementById("chosen-plan-name");
    if (planTitle) planTitle.textContent = " — Plan " + plan.nom;
  }

  picker && chargerPlans().then(function (plans) {
    construirePicker(plans);
    afficherNoteSource();
    renderIcons();
  });

  if (picker) {
    picker.addEventListener("change", function () {
      var coche = form.querySelector('input[name="plan"]:checked');
      planChoisi = coche ? trouverPlan(coche.value) : null;
      var planTitle = document.getElementById("chosen-plan-name");
      if (planTitle) planTitle.textContent = planChoisi ? " — Plan " + planChoisi.nom : "";
    });
  }

  var paymentBox = document.getElementById("payment-instructions");
  var recap = document.getElementById("recap");
  var errorBox = document.getElementById("form-error");
  var errorText = document.getElementById("form-error-text");

  function afficherErreur(message) {
    if (errorBox) {
      if (errorText) errorText.textContent = message;
      errorBox.classList.add("visible");
      errorBox.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      alert(message);
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (errorBox) errorBox.classList.remove("visible");
    if (!form.reportValidity || form.reportValidity()) { /* champs requis OK */ }
    else {
      // reportValidity() est faux : le plus souvent, c'est le captcha
      // ALTCHA non coché (le widget bloque la validation native tant qu'il
      // n'est pas vérifié). Sans ce message, l'envoi échouerait en silence.
      var etatCaptcha = null;
      try { etatCaptcha = widgetAltcha && widgetAltcha.getState ? widgetAltcha.getState() : null; } catch (e) { /* ignore */ }
      if (etatCaptcha === "verifying") {
        afficherErreur("Vérification anti-robot en cours, veuillez patienter quelques secondes puis renvoyer votre demande.");
      } else if (captchaEtat.dispo && !captchaEtat.verifie) {
        afficherErreur("Vérification anti-robot : veuillez cocher la case « Je ne suis pas un robot » avant d'envoyer votre demande.");
      }
      return;
    }

    // Le téléphone est gardé tel quel : le 0 initial n'est jamais retiré.
    // Le serveur le normalise en E.164 Congo (242 + numéro à 9 chiffres).
    var telephone = form.phone.value.trim();
    var chiffres = telephone.replace(/\D/g, "");
    var telValide = (chiffres.length === 9 && chiffres.charAt(0) === "0") ||
      (chiffres.length === 12 && chiffres.indexOf("242") === 0) ||
      (chiffres.length === 13 && chiffres.indexOf("2420") === 0);
    if (!telValide) {
      afficherErreur("Numéro de téléphone invalide : saisissez un numéro congolais à 9 chiffres (ex. 06 000 00 00) ou au format international +242.");
      return;
    }

    // --- Contrôles anti-robot (avant l'envoi) ---
    // Honeypot : un robot qui remplit tous les champs se trahit.
    var piege = form.querySelector("#siteweb");
    if (piege && piege.value.trim() !== "") {
      afficherErreur("Votre demande n'a pas pu être envoyée. Si vous êtes un humain, écrivez-nous à contact@lexora-inc.com.");
      return;
    }
    // Temps minimum : un humain met plus de 4 secondes à remplir le formulaire.
    if (Date.now() - formChargeLe < 4000) {
      afficherErreur("Veuillez patienter quelques secondes avant d'envoyer le formulaire.");
      return;
    }
    // Captcha ALTCHA : exigé quand le widget est disponible.
    if (captchaEtat.dispo && !captchaEtat.verifie) {
      afficherErreur("Vérification anti-robot : veuillez cocher la case « Je ne suis pas un robot » avant d'envoyer votre demande.");
      return;
    }

    var coche = form.querySelector('input[name="plan"]:checked');
    var plan = coche ? trouverPlan(coche.value) : null;
    // TypeAssociation côté API : "Generale" (sans accent), "Entraide", "Mixte".
    var typeAssociation = form.type.value;
    var periodicite = (form.periodicite && form.periodicite.value === "Annuelle") ? "Annuelle" : "Mensuelle";
    var moyen = form.moyen ? form.moyen.value : "";
    var demande = {
      nomAssociation: form.association.value.trim(),
      sigle: (form.sigle ? form.sigle.value.trim() : "") || null,
      typeAssociation: typeAssociation,
      ville: null,
      pays: null,
      presidentNom: form.president.value.trim(),
      presidentEmail: form.email.value.trim(),
      presidentTelephone: telephone,
      planId: plan && plan.id ? plan.id : null,
      periodicite: periodicite,
      moyenPaiementPremierPeriode: moyen || null
    };
    var prixPlan = plan
      ? formatPrix(periodicite === "Annuelle" ? plan.prixAnnuelXAF : plan.prixMensuelXAF) || "Prix à confirmer"
      : "—";
    // Payload ALTCHA (vérification serveur à venir) : lu dans le champ
    // caché créé par le widget, ou gardé depuis l'évènement « verified ».
    var champAltcha = form.querySelector('input[name="altcha"]');
    if (champAltcha && champAltcha.value) demande.altcha = champAltcha.value;
    else if (captchaEtat.payload) demande.altcha = captchaEtat.payload;
    var moyenLabel = { "MTN": "Mobile Money MTN", "Airtel": "Mobile Money Airtel", "Virement": "Virement bancaire" }[moyen] || "À préciser";

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Envoi en cours…"; }

    fetch(SOUSCRIRE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(demande)
    })
      .then(function (reponse) {
        if (!reponse.ok) {
          return reponse.json().catch(function () { return null; }).then(function (corps) {
            var detail = corps && (corps.detail || corps.title || corps.message);
            throw new Error(detail || ("La plateforme a refusé la demande (HTTP " + reponse.status + ")."));
          });
        }
        return reponse.json().catch(function () { return {}; });
      })
      .then(function () {
        if (recap) {
          recap.innerHTML =
            "<dt>Plan choisi</dt><dd>" + escapeHtml(plan ? plan.nom : "—") + " — " + escapeHtml(prixPlan) +
            " (" + (periodicite === "Annuelle" ? "annuel" : "mensuel") + ")</dd>" +
            "<dt>Association</dt><dd>" + escapeHtml(demande.nomAssociation) + " (" + escapeHtml(typeAssociation) + ")</dd>" +
            (demande.sigle ? "<dt>Sigle</dt><dd>" + escapeHtml(demande.sigle) + "</dd>" : "") +
            "<dt>Président(e)</dt><dd>" + escapeHtml(demande.presidentNom) + "</dd>" +
            "<dt>Téléphone</dt><dd>" + escapeHtml(telephone) + "</dd>" +
            "<dt>E-mail</dt><dd>" + escapeHtml(demande.presidentEmail) + "</dd>" +
            "<dt>Membres estimés</dt><dd>" + escapeHtml(form.members.value) + "</dd>" +
            "<dt>Paiement du premier mois</dt><dd>" + escapeHtml(moyenLabel) + "</dd>" +
            (form.message.value.trim() ? "<dt>Message</dt><dd>" + escapeHtml(form.message.value.trim()) + "</dd>" : "");
        }
        if (paymentBox) {
          paymentBox.classList.add("visible");
          paymentBox.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        renderIcons();
      })
      .catch(function (err) {
        afficherErreur("Votre demande n'a pas pu être envoyée : " + err.message +
          " Vos informations sont conservées dans ce formulaire — réessayez dans quelques minutes ou écrivez-nous à contact@lexora-inc.com.");
        // Nouveau défi pour la prochaine tentative.
        if (widgetAltcha && typeof widgetAltcha.reset === "function") {
          widgetAltcha.reset();
          captchaEtat.verifie = false;
          captchaEtat.payload = null;
          configurerAltcha();
        }
      })
      .finally(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Envoyer ma demande d'abonnement";
        }
      });
  });
})();
