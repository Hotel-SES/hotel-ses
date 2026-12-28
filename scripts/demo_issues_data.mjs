/** Demo requests by service: [problem code of the hotel's list (list_items, list 'problem'), [descriptions]]. */
export const ISSUES = {
  TECHNICAL: [
    ["A/C", ["La climatisation souffle de l’air chaud", "Climatiseur très bruyant la nuit", "Le thermostat ne répond pas"]],
    ["Plumbing", ["Évacuation de la douche bouchée", "Fuite sous le lavabo", "Pas d’eau chaude dans la salle de bains"]],
    ["Electrical", ["Lampe de chevet en panne", "Prise du bureau hors service", "L’éclairage de la salle de bains clignote"]],
    ["TV/Audio", ["Pas de signal sur la TV", "Télécommande en panne", "Chaînes internationales manquantes"]],
    ["Lock", ["La serrure de la porte accroche", "Lecteur de carte-clé lent à ouvrir", "La porte du balcon ne ferme pas à clé"]],
  ],
  HOUSEKEEPING: [
    ["Towels", ["Serviettes de bain supplémentaires demandées", "Serviettes de piscine demandées", "Serviettes propres après le spa"]],
    ["Bedding", ["Oreiller supplémentaire demandé", "Couverture supplémentaire pour un enfant", "Draps à changer"]],
    ["Toiletries", ["Réassort shampooing et savon", "Kit brosse à dents demandé", "Plus d’après-shampooing"]],
    ["Cleaning", ["Café renversé sur la moquette", "Balcon à nettoyer", "Sable dans la chambre au retour de la plage"]],
    ["Minibar", ["Réassort du minibar", "Le minibar ne refroidit pas", "Bouteilles d’eau demandées"]],
  ],
  // Restauration: complaints only (no orders)
  FOOD_AND_BEVERAGE: [
    ["Room Service", ["Dîner livré avec 45 minutes de retard", "Erreur dans la commande livrée", "Plat manquant dans la commande room service"]],
    ["Breakfast", ["Petit-déjeuner en chambre arrivé froid", "Petit-déjeuner sans gluten oublié", "Plateau du petit-déjeuner incomplet"]],
    ["Drinks", ["Attente de plus de 20 minutes au bar de la piscine", "Cocktail servi différent de la commande"]],
    ["Food Quality", ["Poisson trop cuit au restaurant", "Plat servi tiède"]],
    ["Billing", ["Consommation du bar facturée deux fois", "Dîner facturé sur la mauvaise chambre"]],
  ],
  CONCIERGE: [
    ["Luggage", ["Prise en charge des bagages au départ", "Bagages à garder jusqu’au soir"]],
    ["Transport", ["Transfert vers l’aéroport d’Enfidha", "Taxi pour la médina de Hammamet", "Navette pour le golf"]],
    ["Keycard", ["Carte-clé démagnétisée", "Deuxième carte-clé demandée"]],
  ],
  SECURITY: [
    ["General", ["Plainte pour bruit de la chambre voisine", "Téléphone perdu près de la piscine", "Client bloqué à l’extérieur sur le balcon"]],
    ["Urgent", ["Odeur de fumée dans le couloir", "Personne inconnue à la porte"]],
  ],
};
