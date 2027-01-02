import Link from "next/link";
import type { Metadata } from "next";
import { LegalLayout } from "@/components/app/LegalLayout";
import { hotelPlace } from "@/lib/hotel";
import { loadHotelIdentity } from "@/lib/server/hotel";
import { APP_NAME } from "@/lib/brand";
import { KEPT_MONTHS, WAITING_DAYS } from "@/lib/checkin";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: `Données personnelles traitées par ${APP_NAME}, finalités, destinataires, cookies, conservation et droits des personnes.`,
};

export default async function PrivacyPolicyPage() {
  const hotel = await loadHotelIdentity();
  const place = hotelPlace(hotel);
  return (
    <LegalLayout>
      <p className="legal-meta">En vigueur depuis le 30 décembre 2026 • Version 2.3</p>

      <header>
        <p className="legal-eyebrow">Protection des données personnelles</p>
        <h1>Politique de confidentialité</h1>
        <p>
          Cette politique décrit les données personnelles que {APP_NAME}, l’outil interne de l’établissement {hotel.name}, enregistre sur le personnel et sur les clients, pourquoi, qui y a accès et
          comment exercer vos droits.
        </p>
      </header>

      <div>
        <section>
          <h2>1. Responsable du traitement</h2>
          <div className="legal-callout">
            <p>
              <strong>Responsable :</strong> {hotel.name}
              {place && `, ${place}`}
            </p>
            <p>
              <strong>Contact :</strong> la direction de l’hôtel, sur place ou par l’intermédiaire de la réception
            </p>
          </div>
          <p>
            Le traitement relève de la loi organique n° 2004-63 du 27 juillet 2004 portant sur la protection des données à caractère personnel, sous le contrôle de l’Instance nationale de
            protection des données personnelles (INPDP).
          </p>
        </section>

        <section>
          <h2>2. Données enregistrées</h2>
          <ul>
            <li>
              <strong>Comptes :</strong> chaque employé a un compte, sur sa propre fiche : un identifiant à son nom, un rôle d’accès et la date de dernière connexion. Le mot de passe est
              conservé sous forme chiffrée par le service d’authentification : personne, administrateur compris, ne peut le lire.
            </li>
            <li>
              <strong>Personnel :</strong> nom, fonction, service, numéro de téléphone professionnel, statut de service (en service, hors service, absent), heure de début du service,
              compétences, horaires habituels, horaires prévus et heures faites par jour, absences (congé, maladie ou autre, avec leurs dates).
            </li>
            <li>
              <strong>Clients :</strong> nom, téléphone, chambre, dates d’arrivée et de départ, nombre d’adultes et d’enfants dans la chambre.
            </li>
            <li>
              <strong>Fiches d’arrivée :</strong> remplies par le client sur son téléphone ou par la réception, pour chaque adulte : nom, prénom, date de naissance, nationalité, type et numéro
              de la pièce d’identité ; pour le groupe : adresse, téléphone, date de départ, nombre d’enfants et signature dessinée. Aucune photo de la pièce n’est prise, et seul le nombre
              d’enfants est demandé. La nationalité et la pièce d’identité permettent à la réception de reconnaître un client déjà venu.
            </li>
            <li>
              <strong>Requêtes :</strong> chambre, service concerné, problème, détails saisis, priorité, statut, auteur, personne affectée, employé qui l’a prise en charge, employé qui l’a
              résolue, heures de création, de prise en charge et de résolution.
            </li>
            <li>
              <strong>Photos des requêtes :</strong> jusqu’à 6 photos par requête, réduites sur l’appareil avant l’envoi, avec l’employé qui les a ajoutées et l’heure. Elles sont gardées
              dans un espace privé : seuls ceux qui peuvent lire la requête les voient, par des liens valables 10 minutes.
            </li>
            <li>
              <strong>Services clients :</strong> chambre, service demandé, type de client (Standard, VIP, Top VIP), note, heure prévue, employés qui l’ont demandé et préparé, et jusqu’à 6 photos du
              résultat, gardées dans le même espace privé.
            </li>
            <li>
              <strong>Rapports étages et objets trouvés :</strong> numéros de chambres et horaires du rapport, nom de l’employé qui l’a signé et heure de signature ; pour un objet, sa
              description, le lieu où il a été trouvé et laissé, une photo gardée dans le même espace privé, et le nom de la personne à qui il a été remis.
            </li>
            <li>
              <strong>Journal d’activité :</strong> pour chaque action faite dans l’application, l’employé qui l’a faite, le collègue pour le compte duquel elle a été faite s’il y en a un, l’heure, l’action et ce
              qu’elle concerne (une requête, une chambre, un employé, un service, un compte ou les droits d’un accès).
            </li>
            <li>
              <strong>Messages :</strong> les messages échangés entre membres du personnel et les fichiers joints, avec leur auteur et leur heure. Seuls les membres d’une conversation
              peuvent la lire : aucun rôle, administrateur et responsable informatique compris, n’a accès aux conversations des autres dans l’application.
            </li>
            <li>
              <strong>Notifications :</strong> les messages que l’application adresse à un employé (une requête qui lui est affectée, un changement de ses horaires) et, s’il a activé les
              alertes sur un appareil, l’adresse technique que son navigateur fournit pour les recevoir. Il les désactive quand il veut dans Paramètres.
            </li>
            <li>
              <strong>Avatars :</strong> les initiales de l’employé sur un fond de couleur, générées par l’application à partir de son identifiant. Ce n’est pas une photo.
            </li>
          </ul>
          <p>{APP_NAME} n’enregistre ni donnée bancaire, ni copie de pièce d’identité, ni localisation.</p>
        </section>

        <section>
          <h2>3. Finalités</h2>
          <ul>
            <li>traiter les requêtes des clients et les transmettre au bon service ;</li>
            <li>enregistrer l’arrivée des clients et tenir leur registre ;</li>
            <li>suivre l’occupation et l’entretien des chambres ;</li>
            <li>organiser le personnel (annuaire, horaires, services) ;</li>
            <li>mesurer la qualité du service (délais de traitement, requêtes par service et par chambre) ;</li>
            <li>sécuriser l’accès à l’outil (comptes personnels, rôles).</li>
          </ul>
        </section>

        <section>
          <h2>4. Qui y a accès</h2>
          <ul>
            <li>
              <strong>Le personnel de l’hôtel</strong>, selon son rôle (réception, ressources humaines, direction, service technique, gouvernance, employé, responsable informatique, administrateur) : chacun ne voit et ne modifie que ce que son rôle permet,
              règle appliquée par la base de données elle-même. Le détail figure dans les <Link href="/tos">conditions d’utilisation</Link>.
            </li>
            <li>
              <strong>Nos prestataires techniques</strong>, pour le compte de l’hôtel : Supabase (base de données et authentification) et Vercel (hébergement de l’application, et contrôle automatique que le formulaire d’arrivée est envoyé par une personne et non par un robot). Pour limiter les envois en masse, l’adresse internet du client est gardée moins de deux heures, sous forme de code.
            </li>
          </ul>
          <p>Les fiches d’arrivée ne sont visibles que de la réception et de l’administrateur, sauf si celui-ci en donne le droit à un autre rôle.</p>
          <p>Aucune donnée n’est vendue ni utilisée à des fins publicitaires.</p>
        </section>

        <section>
          <h2>5. Cookies et stockage sur l’appareil</h2>
          <p>{APP_NAME} n’utilise aucun cookie publicitaire ni outil de mesure d’audience.</p>
          <div className="legal-callout">
            <h3>Cookie de session (strictement nécessaire)</h3>
            <ul>
              <li>
                <strong>Nom :</strong> <code>sb-…-auth-token</code> (Supabase)
              </li>
              <li>
                <strong>Rôle :</strong> garder votre compte connecté entre deux pages.
              </li>
              <li>
                <strong>Durée :</strong> supprimé à la déconnexion ; sinon 400 jours au plus.
              </li>
            </ul>
            <h3>Stockage local du navigateur</h3>
            <ul>
              <li>
                <strong>Thème choisi</strong> (clair, sombre ou système), sur cet appareil uniquement.
              </li>
              <li>
                <strong>Bandeau d’installation</strong> : la date à laquelle vous l’avez fermé, pour ne pas le réafficher pendant 7 jours.
              </li>
              <li>
                <strong>Visite guidée</strong> : la date à laquelle vous l’avez vue, pour ne pas la remontrer à chaque connexion sur cet appareil.
              </li>
              <li>
                <strong>Application installée</strong> : les fichiers de l’application (pas vos données), pour un démarrage rapide et une page hors connexion.
              </li>
              <li>
                <strong>Alertes</strong> : si vous les activez, votre navigateur garde l’abonnement qui permet de vous alerter sur cet appareil.
              </li>
            </ul>
          </div>
        </section>

        <section>
          <h2>6. Conservation</h2>
          <ul>
            <li>
              <strong>Comptes :</strong> aussi longtemps que la fiche de l’employé. Le compte est supprimé avec la fiche, ou quand elle est anonymisée. Un compte désactivé reste
              enregistré mais ne peut plus se connecter.
            </li>
            <li>
              <strong>Messages :</strong> conservés tant que la conversation existe. L’auteur d’un message peut le supprimer : son texte et ses fichiers sont alors effacés. Les messages
              d’un employé qui quitte l’hôtel restent dans les conversations, sous son nom.
            </li>
            <li>
              <strong>Journal d’activité :</strong> conservé sans limite de durée à ce jour ; ses lignes ne peuvent être ni modifiées ni supprimées, y compris par l’administrateur. Il garde
              le nom de l’employé tel qu’il était au moment de l’action, même après la suppression de sa fiche.
            </li>
            <li>
              <strong>Personnel :</strong> jusqu’à la suppression de l’employé par les ressources humaines.
            </li>
            <li>
              <strong>Fiches d’arrivée :</strong> effacées automatiquement {KEPT_MONTHS} mois après le départ, ou au bout de {WAITING_DAYS} jours si la réception ne les a pas confirmées.
            </li>
            <li>
              <strong>Clients et requêtes :</strong> conservés pour l’historique des chambres et les analyses. {APP_NAME} ne les supprime pas automatiquement : une requête se supprime depuis
              l’application, et toute autre suppression se demande au contact ci-dessus.
            </li>
          </ul>
        </section>

        <section>
          <h2>7. Sécurité</h2>
          <ul>
            <li>comptes personnels, mot de passe temporaire à changer dès la première connexion ;</li>
            <li>droits vérifiés par le serveur et par la base de données pour chaque action, selon le rôle ;</li>
            <li>connexions chiffrées (HTTPS) ;</li>
            <li>désactivation immédiate d’un compte par le responsable informatique ou l’administrateur ;</li>
            <li>journal d’activité que personne ne peut modifier.</li>
          </ul>
        </section>

        <section>
          <h2>8. Vos droits</h2>
          <p>
            Toute personne concernée, membre du personnel ou client, peut demander l’accès à ses données, leur rectification ou leur suppression, et s’opposer à leur traitement pour un motif
            légitime. Adressez votre demande à la direction de l’hôtel, sur place ou par l’intermédiaire de la réception. Vous pouvez aussi saisir l’INPDP.
          </p>
        </section>
      </div>

      <footer className="legal-footer">
        <div>
          &copy; {new Date().getFullYear()} {hotel.name} • {APP_NAME}
        </div>
        <div>
          <Link href="/tos">Conditions d’utilisation</Link>
          <Link href="/login">Page de connexion</Link>
        </div>
      </footer>
    </LegalLayout>
  );
}
