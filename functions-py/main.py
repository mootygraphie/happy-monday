"""Happy Monday : notifications programmées (Firebase Cloud Functions, Python).

Toutes les 5 minutes (heure de Paris), exécute le même script que la GitHub Action « push »
(send_push.py, copié ici au déploiement) : sondage ouvert, rappel avant la clôture, boosters, récap,
anniversaires, ballon caché, rappels d'événements, annulation, message de clôture, comptes.
Tant que config/pushScheduled n'est pas à true, la fonction ne fait rien : l'Action garde la main.
Le Vestiaire, la Messagerie, les messages des super admins et les tests sont envoyés à part, à la seconde
(functions/index.js), dès que config/pushFunctions est à true.
"""
import os

from firebase_functions import scheduler_fn, options
from firebase_functions.params import SecretParam

VAPID_PRIVATE_KEY = SecretParam("VAPID_PRIVATE_KEY")
HM_SA = SecretParam("HM_SA")  # le compte de service (un nom de secret ne peut pas commencer par FIREBASE_)


@scheduler_fn.on_schedule(
    schedule="*/5 * * * *",
    timezone=scheduler_fn.Timezone("Europe/Paris"),
    region="europe-west1",
    secrets=[VAPID_PRIVATE_KEY, HM_SA],
    memory=options.MemoryOption.MB_512,
    timeout_sec=300,
    max_instances=1,  # jamais deux passages en même temps
)
def planifie(event: scheduler_fn.ScheduledEvent) -> None:
    os.environ["VAPID_PRIVATE_KEY"] = VAPID_PRIVATE_KEY.value
    os.environ["FIREBASE_SA"] = HM_SA.value
    os.environ["HM_IN_FUNCTION"] = "1"
    import send_push
    if send_push.req("config/pushScheduled") is not True:
        print("Notifications programmées : l'Action GitHub garde la main (config/pushScheduled pas à true).")
        return
    try:
        send_push.main()
    except SystemExit as e:  # le script s'arrête proprement par sys.exit (ex. clé manquante)
        print("Arrêt :", e)
