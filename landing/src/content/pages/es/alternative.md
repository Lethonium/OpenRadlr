---
page: alternative
lang: es
title: Alternativa gratuita a Zwift con carreras y ERG
description: OpenRadlr, alternativa gratuita y de código abierto a Zwift para navegador y Android. Precio, plataformas y ERG frente a Zwift, MyWhoosh, ROUVY y Kinomap.
faq:
  - q: ¿Existe una alternativa totalmente gratuita a Zwift?
    a: OpenRadlr es gratuito, sin suscripción y sin funciones de pago, y MyWhoosh se presenta a sí mismo como una aplicación de ciclismo indoor gratuita. Pero son muy distintos. OpenRadlr es de código abierto, funciona en un navegador y no necesita cuenta; MyWhoosh es una aplicación que se instala y no tiene código fuente público.
  - q: ¿Puedo usar mis entrenamientos de Zwift en OpenRadlr?
    a: Sí. OpenRadlr importa archivos de entrenamiento .zwo, .erg y .mrc y los ejecuta en modo ERG, en el que el rodillo mantiene los vatios objetivo. La biblioteca de entrenamientos de Zwift no forma parte de OpenRadlr, pero sirve cualquier archivo .zwo que tengas o que exportes desde una web de planes de entrenamiento.
  - q: ¿Funciona mi mando Zwift Click o Play con OpenRadlr?
    a: Los mandos Zwift Click, Play y Ride pueden cambiar de marcha y girar en OpenRadlr, y los mandos OpenBikeControl también funcionan. El Zwift Click v2 está verificado aquí. Para eso no necesitas una cuenta de Zwift.
  - q: ¿Qué no tiene OpenRadlr que sí tiene Zwift?
    a: Una comunidad mucho mayor, muchos más mundos y eventos, una aplicación para iOS y compatibilidad con ANT+ FE-C. OpenRadlr son dos mundos, una comunidad pequeña y, por ahora, solo Bluetooth.
---

# Una alternativa gratuita a Zwift

**OpenRadlr es una alternativa gratuita a Zwift.** No cuesta nada, no necesita cuenta y funciona en Chrome o Edge en tu ordenador o en una aplicación para Android. Conectas un rodillo inteligente por Bluetooth y pedaleas por islas en 3D con otros ciclistas, bots y entrenamientos ERG. Además es de código abierto, así que puedes alojar tu propio servidor. Esta página lo compara con honestidad con Zwift, MyWhoosh, ROUVY y Kinomap, incluido lo que OpenRadlr no puede hacer.

*Verificado el 30 de diciembre de 2026. Los precios y las funciones pueden cambiar. [Fuentes](#fuentes)*

## La comparación

| | OpenRadlr | Zwift | MyWhoosh | ROUVY | Kinomap |
| --- | --- | --- | --- | --- | --- |
| Precio | Gratis | [19,99 $ o 19,99 € al mes, 199,99 $ o 199,99 € al año; Zwift Plus 29,99 $ o 29,99 € al mes](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) | Se presenta como una aplicación gratuita | 19,99 € al mes o 179,99 € al año (plan Single) | 11,99 € al mes o 89,99 € al año |
| Prueba gratuita | No hace falta | 14 días en los planes mensuales | No hace falta | 7 días, después 20 km gratis al mes | 14 días, luego un modo gratuito limitado |
| Plataformas | Chrome y Edge en Windows, macOS, Android y ChromeOS; aplicación para Android; iPhone y iPad con el navegador Bluefy | Mac, iOS, Windows, Android, Apple TV | iOS, Android, macOS, PC | Windows, Mac, iOS, Android, iPad, Apple TV | Aplicaciones para iOS y Android; una pantalla web en otros dispositivos |
| Funciona en un navegador | Sí | No, aplicación que se instala | No, aplicación que se instala | No, aplicación que se instala | No, aplicación para el móvil (una pantalla web solo la muestra en otro dispositivo) |
| Código abierto, se puede alojar uno mismo | Sí, AGPL, un contenedor Docker | Sin código fuente público | Sin código fuente público | Sin código fuente público | Sin código fuente público |
| Cuenta obligatoria | No (opcional, para la copia de seguridad) | Sí | Sí (inicio de sesión) | Sí | Sí |
| Salidas en grupo y carreras | Sí, con bots que llenan las carreteras tranquilas | Sí | Sí (clubes, eventos, carreras) | Sí | Sesiones multijugador en directo |
| Entrenamientos ERG e importación de .zwo | Sí (.zwo, .erg, .mrc) | Sí | Importación de entrenamientos con su editor web | Sí (.zwo, .erg, .mrc) | — |
| Subida a Strava | Sí, y descarga en .fit, .gpx y .tcx | Sí | Sí | Sí | Sí |

Un guion significa que no pudimos verificar la respuesta en el sitio web del producto y no quisimos adivinar. «Aplicación que se instala» significa que el sitio web del producto enumera aplicaciones para cada plataforma y ninguna forma de pedalear en un navegador.

## En qué se diferencia OpenRadlr

**Sin suscripción y sin cuenta.** Abre la página, escribe un nombre, conecta el rodillo y pedalea. Sin cuenta, tu perfil con peso, FTP y dispositivos se queda en tu dispositivo. La cuenta es opcional: guarda una copia de tu perfil, tu progreso y tus salidas y los sincroniza con tus otros dispositivos, la frecuencia cardiaca solo si lo permites. El acceso completo a Zwift requiere una suscripción de pago. Después de la prueba, ROUVY te permite recorrer hasta 20 km gratis al mes. Kinomap requiere una cuenta.

**Código abierto y alojamiento propio.** El servidor está escrito en Rust, el cliente en JavaScript sin más, y un solo contenedor Docker lo ejecuta todo. Un club o un colegio puede alojar su propio servidor en un VPS pequeño o en casa. Ninguna de las demás puedes alojarla tú. OpenRadlr también forma parte de [OpenBikeNet](https://github.com/OpenBikeNet), un protocolo abierto para que ciclistas de distintas apps de ciclismo indoor se vean en recorridos compartidos.

**Basta con un navegador.** No hay nada que instalar en Windows, macOS, Chromebooks o Android con Chrome o Edge, porque estos navegadores pueden hablar con tu rodillo mediante Web Bluetooth. La [página del navegador](/es/en-el-navegador/) lo explica con detalle. Android tiene además una aplicación gratuita con Bluetooth nativo, y en un iPhone o iPad lo resuelve el navegador Bluefy.

**Bots que animan las carreteras.** Los bots pedalean contigo cuando hay poca gente conectada, siempre marcados como bots, y dejan sitio a medida que se unen ciclistas. Rara vez pedaleas solo por la isla principal, ni siquiera a las 6 de la mañana.

**Entrenamientos, cambios de marcha y mandos.** Los entrenamientos ERG ejecutan las sesiones integradas, las que creas tú o tus propios archivos .zwo, .erg y .mrc; los planes de entrenamiento las reparten semana a semana. El cambio de marcha virtual funciona con el estándar FTMS, así que un montaje de una sola velocidad como el Zwift Cog también obtiene marchas. Los mandos Zwift Click, Play y Ride y los dispositivos OpenBikeControl cambian de marcha y giran.

## Dónde son mejores los demás

Ser honestos importa más que ganar una tabla.

- **Tamaño.** Zwift tiene con diferencia la mayor comunidad, con eventos, carreras y planes de entrenamiento estructurados a todas horas. OpenRadlr tiene dos mundos, la isla principal y las islas de la bahía, y una comunidad pequeña.
- **Plataformas.** No hay aplicación para iOS, y en iPhone y iPad necesitas el navegador Bluefy. Zwift, MyWhoosh y ROUVY tienen aplicaciones para iOS, y Zwift y ROUVY tienen aplicaciones para Apple TV.
- **ANT+.** OpenRadlr se conecta solo por Bluetooth. Un rodillo que solo ofrezca ANT+ FE-C todavía no funciona; ANT+ está previsto.
- **Contenido.** ROUVY usa vídeo real de carreteras reales, y Kinomap está construido en torno a rutas en vídeo. OpenRadlr es un mundo de juego.
- **Pulido y alcance.** Las aplicaciones más grandes tienen ligas de carreras profesionales, una gran biblioteca de planes de entrenamiento y años de refinamiento.

## Cambiarte desde Zwift

1. **Comprueba el rodillo.** Cualquier rodillo con Bluetooth FTMS o Cycling Power funciona; la [lista de rodillos](/es/rodillos/) muestra cómo saberlo. Si tu rodillo solo habla ANT+ FE-C, todavía no se conectará.
2. **Cierra Zwift.** Un rodillo acepta una sola conexión Bluetooth de control, así que cierra Zwift antes de conectarte en OpenRadlr. Otra aplicación que siga conectada al rodillo es una causa frecuente de «conectado, pero 0 W».
3. **Trae tus entrenamientos.** Exporta tus entrenamientos como archivos .zwo e impórtalos en OpenRadlr (.erg y .mrc también sirven); se ejecutan en modo ERG.
4. **Trae tu mando.** Un mando Zwift Click, Play o Ride se empareja con *Mando*, cambia de marcha, de carril y maneja los menús. Un Zwift Cog sigue funcionando, ya que OpenRadlr cambia las marchas por software mediante FTMS.
5. **Conserva tu enlace con Strava.** Conecta Strava una vez y envía tú mismo cada salida a Strava al terminar, como salida virtual con mapa.

Tu nivel de Zwift, tu XP y tus desbloqueos se quedan en Zwift. OpenRadlr empieza con un perfil nuevo en el que indicas tu peso y tu FTP, y el estudio de spinning y los objetivos ERG siguen esa FTP.

## Cómo es una primera salida

Abres la página en Chrome o Edge, escribes un nombre y conectas el rodillo. Eliges una ruta: hay carreteras por valles, a lo largo de una costa rocosa y por un puerto de montaña en la isla principal, o por cuatro islas unidas por puentes en las islas de la bahía. Otros ciclistas ya están en la carretera, así que puedes ponerte a rueda para ahorrar vatios o unirte a una carrera durante su cuenta atrás. Cada media hora empieza una clase del estudio de spinning, si prefieres seguir los bloques de un entrenador. Después ves tu curva de potencia, tu frecuencia cardiaca y tu desnivel, y puedes enviar la salida a Strava o descargar el archivo.

## ¿Cuál deberías usar?

Si quieres una comunidad enorme y entrenamiento guiado por planes, Zwift es la referencia y cuesta en consecuencia. Si quieres una aplicación gratuita que se instala y una gran escena de carreras, MyWhoosh merece un vistazo. Si lo que más importa son las rutas en vídeo de carreteras reales, encajan mejor ROUVY o Kinomap. Si quieres algo gratuito, sin cuenta, en el navegador, de código abierto o con un servidor propio, prueba OpenRadlr. Nada te impide usar varias.

Para una visión aún más amplia, el directorio [Smart Trainer Apps](https://smarttrainerapps.com/) compara unas 150 aplicaciones lado a lado.

¿Dudas de que tu rodillo funcione? Lee qué [rodillos son compatibles](/es/rodillos/).

## Fuentes

- Zwift · [Precios y pruebas](https://support.zwift.com/en_us/pricing-and-billing-faq-HygeG0ybH7) · [Entrenamientos personalizados](https://support.zwift.com/en_us/custom-workouts-ryGOTVEPs)
- MyWhoosh · [Plataformas y funciones](https://www.mywhoosh.com/) · [Strava](https://www.giga.de/tech/mywhoosh-mit-strava-verbinden-so-geht-ihr-vor--01KJ5M9VPFVFWTNX38HPBB8NAT)
- ROUVY · [Precios](https://rouvy.com/pricing) · [Distancia gratuita al mes](https://support.rouvy.com/hc/en-us/articles/12967187882385-Subscription-FAQ) · [Importación de entrenamientos](https://support.rouvy.com/hc/en-us/articles/33398875835921-Workouts-in-ROUVY)
- Kinomap · [Suscripciones y prueba](https://support.kinomap.com/hc/en-us/articles/115000932446-How-to-choose-your-Kinomap-subscription) · [Dispositivos compatibles](https://support.kinomap.com/hc/en-us/articles/360020422492-What-are-the-requirements-to-run-the-app-smoothly)
- OpenRadlr · [Dispositivos compatibles](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)
