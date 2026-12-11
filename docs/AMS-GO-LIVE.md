# AMS GO LIVE-protocol

Gebruik dit protocol voor elke AMS-release en productiehotfix. Maak per release een kopie van het [vrijgaveformulier](AMS-RELEASE-CHECKLIST.md). Koppel het ingevulde formulier aan de release-PR of het incident.

## 1. Leg bron en kandidaat vast

1. Noteer de actieve PROD-portalrevisie, de workerdigest, de geplande jobs en de huidige DEV-revisie. Gebruik de revisies die daadwerkelijk verkeer verwerken of draaien.
2. Vergelijk PROD met Git en DEV. Voeg eventuele productiehotfixes eerst toe aan de ontwikkelbasis. Zet per bewuste DEV-afwijking in de PR waarom die nodig is. Behandel correcties aan PROD-records als afzonderlijk herstelwerk.
3. Bouw één keer vanuit een schone Git-commit met `cloudrun/cloudbuild-release.yaml`. Bewaar commit, Cloud Build-ID en de digests van portal en worker. Gebruik per omgeving diezelfde digests. Een kopie tussen registries is toegestaan zolang de digest gelijk blijft.
4. Controleer per omgeving het Cloud-project, de Firestore-database, de serviceaccounts, de secretverwijzingen, de hosts, de mailroutering, de Maps-sleutelbeperkingen en de scheduler. Leg wijzigingen in rechten, routes, flags of jobs vast naast de codewijziging. Gebruik in DEV testdata en afgesproken testinboxen. Bewaar alleen secretverwijzingen in het vrijgaveformulier.

## 2. Beproef de definitieve build

1. Voer de volledige Git-regressiesuite uit. Voer ook `npm run test:prod-config` uit vanuit `cloudrun/transport-proof`. Registreer de resultaten en de geteste commit.
2. Test in DEV door te beginnen bij de normale gebruikersingang. Maak voor schrijftests herkenbare synthetische dossiers. Blokkeer Sheets en GAS voor operationele verzoeken, inclusief vanuit de worker. Controleer bij de start en na afloop dat actieve routes Firestore gebruiken.
3. Zet dezelfde build in PROD klaar als kandidaat met **0% regulier verkeer**. Controleer daar de effectieve PROD-configuratie, normale inlog, autorisatie, actieve routes en leesresultaten. Voer lifecycle-schrijftests uit op geïsoleerde proefdata. Controleer echte mailbezorging via afgesproken testinboxen.
4. Verifieer elke belangrijke actie van knop tot resultaat. Controleer de zichtbare uitkomst na verversen, de opgeslagen Firestore-gegevens, eventuele kalenderclaims en waar van toepassing de notificatie en bezorgstatus. Registreer ook het resultaat bij een geblokkeerde actie.

| Onderdeel | Minimale vrijgaveproef |
|---|---|
| Inlog en rollen | Echte inlogcode voor Manager, Auditor en Observer voor zover de rollen actief zijn in de release. Controleer sessie na browserherstart, uitloggen, autorisatie per rol en de opdrachtgever- en scopebegrenzing. |
| Lifecycle | Manager plant, toegewezen Auditor ziet **Pending Acceptance** en accepteert. Test selfplanning, Complete inclusief datum en uren, en Cancel, Reject en Readjust via de toepasselijke Manager- en Auditorknoppen. Toekomstige afronding blijft geblokkeerd. Controleer **Active**, **Completed** en zo nodig rotatiehistorie. |
| Planning en scopes | Losse scope, gezamenlijk bezoek en meerdaagse boeking. Test een geldige SWAP, een overlap en een datum buiten het venster. Controleer de weergegeven bedrijven, dagen en tijden. Test EXT en Undo enkelvoudig en in groep. MPS-ABC blijft uitgesloten. |
| Bedrijven en Staff | Controleer bedrijfsscope, uren, GPS, rollen, activering en wijzigingen aan inlogadres. Auditor-Companies toont eigen bedrijven. Company Map toont de toegestane locaties, bewaart de keuze per browserprofiel en kan het Spaanse en Portugese vasteland inpassen. Controleer Rotation en Availability. |
| Mail en jobs | Vergelijk Firestore-event, routeringsbesluit en aankomst in de proefinbox. Beproef Ready-annulering naar de ECAS-route, auditorwissel pas na acceptatie en deduplicatie bij opnieuw uitvoeren. Controleer toegangsrechten en jobstatus. |
| Domein | Controleer HTTPS, inloggen, Company Map en links uit notificatiemails op `ams.agriqa.es`. Controleer de `run.app`-link als terugvalroute. |

Een proef is **PASS** met verwacht resultaat en bewijs. **N.V.T.** vraagt een concrete reden en geldt alleen voor een functie buiten de release. Een ontbrekende of gefaalde kritieke proef betekent **NO GO**. Na een codewijziging krijgt de kandidaat een nieuwe digest en doorloopt hij de vrijgaveproef opnieuw.

## 3. Schakel over en controleer

1. Leg de **GO** vast met naam en tijdstip. Noteer de vorige revisie, verkeersverdeling, workerinstellingen en, bij datamigratie, het herstelpunt en de proef van de terugzetprocedure.
2. Schakel het verkeer om naar de vastgelegde revisie. Werk alleen de jobs bij die bij de release horen. Lees verkeersverdeling en actieve jobimage terug. Controleer bij een workerwissel dat één worker verantwoordelijk is voor dezelfde verzending.
3. Doe direct op het openbare domein een rooktest als Manager en Auditor. Controleer inlog, grid, de gewijzigde functie, fouten, Firestore en waar van toepassing de wachtrij. Gebruik operationele dossiers voor leescontroles. Gebruik voor schrijfacties de afgesproken proefrecords.
4. Controleer nogmaals na 30 minuten en bij de eerstvolgende geplande uitvoering van een gewijzigde job. Leg de uitkomst en de afhandeling van de proefrecords vast.

## 4. Val zo nodig terug

Bij een kritieke inlog- of routefout, een onjuiste boeking of ontvanger, of een operationele Sheets/GAS-aanroep, zet het portaalverkeer terug naar de vooraf geregistreerde revisie. Pauzeer de betrokken worker of job als er risico is op verdere writes of mails. Controleer daarna het publieke domein en de status van de jobs.

Een verkeersrollback draait opgeslagen gegevens of verstuurde mail niet terug. Bewaar de mutatie-ID’s, snapshots en bezorgstatus. Lees bij een onzekere opslag eerst Firestore en de agenda terug. Herstel aantoonbare mutaties per dossier en houd rekening met updates die intussen zijn gedaan. Leg ook vast welke ontvangers zo nodig een correctie moeten krijgen.

## 5. Ontwikkelbasis voor AMS 3.0

Bij de terugvoer op 11 december 2026 draaide PROD op `ams20-portal-candidate-portal-domain-alias-261211`. De eerste geïntegreerde DEV-revisie was `ams-fase12-dev-prod-parity-261211` uit `ceb79eb3`. Die bevatte de teruggevoerde PROD-portaalfixes plus de bestaande DEV-logica voor vervolgaudits.

Bij de hercontrole op 11 december kreeg diezelfde PROD-revisie nog 100% van het PROD-verkeer. `ams-fase12-dev-centered-hours-261211` uit `52fd3043` kreeg 100% van het DEV-verkeer. Deze DEV-revisie bevat daarbovenop de Company map-navigatiefix en de gecentreerde uren in Active en Completed. Controleer vóór een volgende release altijd de actuele verkeersverdeling.

DEV gebruikt zijn eigen Firestore, accounts en mailconfiguratie. De PROD-staffworker is reproduceerbaar uit Git en draait alleen met de bedoelde PROD-jobconfiguratie.

De integratietak en [PR #150](https://github.com/agridesk/Audit-planning/pull/150) koppelen het werk terug naar `dev`. Gebruik voor 3.0 de expliciete tak `development/ams-3.0`, die vanaf dezelfde teruggevoerde bron vertrekt. Neem eventuele latere 2.x-hotfixes meteen in die tak op.

| Buildreferentie | Waarde |
|---|---|
| PROD-portal | `sha256:3c912b70e2a9b63d187523a90a5f4f1b9ceb6118588e4201947365dd147648df` |
| Eerste DEV-portal na PROD-terugvoer | `sha256:bdc3100149cbcff8dd6e41b7731dc3d174dc65ef85eac611224903b0a397b9de` |
| DEV-portal met Company map en gecentreerde uren | `sha256:a62aca4600751b5b64f0b33a9e3d31b31c2f206f5f9afc3e6f718e3fb81aa90e` |
| Cloud Build voor DEV met gecentreerde uren | `5269bb26-92cf-4e01-8093-bbbcca4a6329` |
| PROD-staffworker | `sha256:95a9a5443765431ddc0446c44c2d2ca528b57aca8df1f8f94c14de612bbb9ba7` |
| Cloud Build voor DEV | `cabe5433-6ac5-40be-8f64-f5be6efb96db` |
