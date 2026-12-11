# GO LIVE-protocol voor AMS 2.0

## 1. Leg de release vast

- Begin op de gedeelde DEV-bron. Bekijk welke actieve portal- en workerrevisies en jobs in PROD afwijken van Git. Vergelijk bij een noodpatch de actieve images met hun gemeenschappelijke voorganger en neem de code eerst op in DEV. Verwerk correcties aan productiedata als een afzonderlijke migratie.
- Noteer Git-commit, Cloud Build-ID, portal- en workerdigest, naam en status van de geplande jobs, vorige revisie en verantwoordelijke voor vrijgave en terugval.
- Bouw de portal met `cloudrun/transport-proof/Dockerfile`. Bouw de staff-notificatieworker met `cloudrun/staff-notification-worker/Dockerfile` vanuit `cloudrun` als context. Promoveer dezelfde digests per component. Houd projecten, Firestore-databases, secretverwijzingen, mailrouting, toegestane hosts en jobinstellingen in de omgevingsconfiguratie.

## 2. Proef vóór de omschakeling

Zet de kandidaat zonder regulier verkeer klaar. Gebruik per omgeving een eigen serviceaccount en Firestore-database. Gebruik synthetische audits en afgesproken testinboxen voor elke schrijftest. De proefomgeving blokkeert operationele aanroepen naar Sheets en GAS. Controleer worker, mailroutering en scheduler ook afzonderlijk.

| Onderdeel | Minimale proef |
|---|---|
| Inlog en rollen | Echte inlogcode voor Manager, Auditor en Observer. Controleer de juiste toegang, de rol na verversen, de opdrachtgever- en scopebegrenzing en de 14-daagse cookie. |
| Grid en lifecycle | Active en Completed. Manager plant, toegewezen auditor ziet Pending acceptance en accepteert. Controleer selfplanning, Complete met datum en uren, en Cancel, Reject en Readjust via de toepasselijke Manager- en Auditorknoppen. Controleer dat een toekomstige audit niet kan worden afgerond. |
| Planning en EXT | Plan losse, gecombineerde en meerdaagse afspraken. Test SWAP met een geldig paar en met een echt tijdconflict, en controleer de getoonde datums en tijdvakken. Test EXT en Undo enkelvoudig en in groep. MPS-ABC blijft uitgesloten. |
| Bedrijven en Staff | Controleer bedrijfsscope, uren, GPS, Staff-rollen, e-mailadres, activering en Observer-rechten. Auditor-Companies toont eigen bedrijven. Company Map toont alle toegestane locaties, bewaart de kaartkeuze en voert Fit uit. Controleer ook Rotation en Availability. |
| Mail en jobs | Vergelijk Firestore-event, routeringsbesluit en de echte proefmail. Test dat Ready-annulering naar de afgesproken ECAS-inbox gaat en een auditorwissel pas na acceptatie wordt gemeld. Controleer deduplicatie en foutafhandeling. |
| Domein | Controleer HTTPS, inloggen, Company Map en links uit notificatiemails op `ams.agriqa.es`. Controleer ook de overdracht op de `run.app`-link als die nog als terugval dient. |

Gebruik de echte gebruikersingang. Controleer na opnieuw laden de uitkomst in het scherm en lees de relevante Firestore-wijzigingen terug. Registreer per proef rol, scenario, revisie, tijdstip, verwacht resultaat en bewijs. Een gefaalde of ontbrekende kritieke proef betekent **NO GO**.

## 3. Vrijgeven

1. Noteer formeel **GO**, de vrijgegeven digests, de oude revisie en de herstelstappen. Bevestig eerst de terugval en de back-up voor eventuele migraties.
2. Schakel Cloud Run-verkeer om en wijzig jobs alleen als de release dit vereist. Controleer het actieve verkeer en de workerrevisie.
3. Rooktest op het publieke domein met een echte sessie. Controleer Grid, het gewijzigde scherm, Firestore- en wachtrijstatus en de scheduler. Gebruik bestaande productiedossiers alleen-lezen. Houd de eerste fouten en mailstatus in het oog en leg de resultaten vast.

## 4. Terugval

Zet bij een defecte inlog, kritieke route, onjuiste boeking of routering, of een onverwachte Sheets/GAS-aanroep het verkeer terug naar de vooraf geregistreerde revisie. Pauzeer uitsluitend de betrokken worker of job als er risico is op verdere mail of writes. Test de vorige revisie op het publieke domein. Controleer Firestore en notificaties afzonderlijk. Een verkeersrollback draait opgeslagen gegevens of verstuurde mail niet terug. Bij onzekere opslag eerst teruglezen en daarna over een retry beslissen.

## Referentie voor de eerste terugvoer naar DEV

- PROD-portal `ams20-portal-candidate-portal-domain-alias-261211`, image `sha256:3c912b70e2a9b63d187523a90a5f4f1b9ceb6118588e4201947365dd147648df`.
- DEV vóór integratie `ams-fase12-dev-00880-fun`, image `sha256:4c3b647f4f5de8be0ec21751480bb3ba6c364eeeba8372a35fa2876baf8486c9`.
- Gemeenschappelijke portaalbasis `sha256:ab24a61c10996c3c244de049595177173137fe510916f1eb55b8eff3b55f581e`.
- Actieve PROD-staffworker `sha256:95a9a5443765431ddc0446c44c2d2ca528b57aca8df1f8f94c14de612bbb9ba7`. De actieve DEV-job is een aparte Model C-proefworker. De PROD-ontvangers en de PROD-jobconfiguratie horen alleen thuis in PROD.
