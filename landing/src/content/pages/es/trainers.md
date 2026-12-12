---
page: trainers
lang: es
title: Rodillos inteligentes compatibles y conexión
description: ¿Qué rodillos inteligentes funcionan con OpenRadlr? Los de Bluetooth FTMS o Cycling Power. Consejos para Wahoo, Tacx, Elite, Saris, Wattbike y Van Rysel.
faq:
  - q: ¿Funciona mi rodillo inteligente con OpenRadlr?
    a: Si se conecta por Bluetooth y ofrece FTMS (Fitness Machine Service) o Cycling Power, sí. La mayoría de los rodillos vendidos en los últimos años lo hacen. Un rodillo que solo habla ANT+ FE-C, o solo un protocolo propio, todavía no funciona.
  - q: ¿Funciona OpenRadlr con rodillos ANT+?
    a: Todavía no. ANT+ FE-C está previsto para las aplicaciones nativas. Muchos rodillos ANT+ ofrecen también Bluetooth FTMS, y esos funcionan.
  - q: ¿Qué rodillos se han probado?
    a: El Wahoo KICKR Core y el Van Rysel D500, y el mando Zwift Click v2. Todo lo demás de esta página se basa en lo que dicen los propios fabricantes sobre FTMS, no en pruebas nuestras. Cuéntanos qué te funciona a ti.
  - q: ¿Puedo usar un medidor de potencia en un rodillo clásico?
    a: Sí. Un medidor de potencia Bluetooth muestra tu potencia y maneja el juego, pero sin control de la resistencia un rodillo clásico no puede seguir la pendiente de la carretera ni mantener objetivos ERG.
---

# Rodillos inteligentes compatibles

**OpenRadlr funciona con cualquier rodillo inteligente que se conecte por Bluetooth y ofrezca FTMS o Cycling Power.** FTMS es el Fitness Machine Service, el estándar abierto que usan la mayoría de los rodillos vendidos en los últimos años para la potencia, la cadencia y el control de la resistencia. Cycling Power es el estándar más antiguo que usan los medidores de potencia y algunos rodillos. Si las especificaciones de tu rodillo dicen «Bluetooth FTMS», debería funcionar. Hemos probado un Wahoo KICKR Core y un Van Rysel D500; las demás marcas de abajo se basan en lo que dicen los fabricantes.

## Cómo saber si tu rodillo funciona

1. **Busca Bluetooth FTMS o Bluetooth Cycling Power** en las especificaciones o en el manual. Palabras de marketing como «inteligente», «interactivo» o «compatible con Zwift» no te dicen nada; el nombre del protocolo, sí.
2. **ANT+ FE-C por sí solo no basta.** Por ahora OpenRadlr habla solo Bluetooth (ANT+ está previsto). La mayoría de los rodillos con ANT+ FE-C ofrecen también Bluetooth FTMS.
3. **Compruébalo en la pantalla de inicio.** Conecta el rodillo en OpenRadlr. Si la pantalla de configuración muestra la potencia y la cadencia en directo, funciona. El *Diagnóstico de dispositivos* enumera los servicios encontrados, y *Copiar informe* lo deja todo en el portapapeles para un informe de error.

Necesitas Chrome o Edge en Windows, macOS, Android o ChromeOS, la aplicación gratuita para Android, o el navegador Bluefy en un iPhone o iPad. Safari no puede hablar con dispositivos Bluetooth. Más en [ciclismo indoor en el navegador](/es/en-el-navegador/).

## Marca por marca

La tabla dice lo que cada fabricante publica sobre Bluetooth FTMS. «Probado» significa que lo hemos usado nosotros mismos en OpenRadlr; nada más está marcado como probado.

| Marca | Lo que dice el fabricante | Probado | Consejo de conexión |
| --- | --- | --- | --- |
| Wahoo (KICKR, CORE, BIKE) | [La página de ciclismo indoor de Wahoo](https://www.wahoofitness.com/devices/indoor-cycling/view-all) dice que los KICKR actuales hablan ANT+ FE-C y Bluetooth FTMS. Los más antiguos recibieron FTMS por firmware: las notas de versión de Wahoo lo indican para el KICKR 2018 (v4), el 2020 (v5) y el CORE, desde junio de 2021; los KICKR originales hasta la v3 no tienen entrada de FTMS en las notas que encontramos. | KICKR Core | Actualiza primero el firmware en la aplicación de Wahoo, y luego ciérrala, igual que Zwift. Los rodillos Wahoo más nuevos admiten varias conexiones Bluetooth, pero dos aplicaciones que envían órdenes de resistencia se pelean entre sí. |
| Tacx (Garmin) | [La página para desarrolladores de Tacx en Garmin](https://developer.garmin.com/tacx-trainer/overview) documenta el control FTMS y Cycling Power para los Tacx actuales, con una tabla por modelo y notas de firmware. Los modelos más antiguos (Flow, Vortex, Bushido, el NEO original) pueden no tener Bluetooth FTMS, así que comprueba tu modelo allí. | No | Mira las notas de firmware del modelo en esa página, actualízalo con las aplicaciones Tacx de Garmin y cierra la aplicación Tacx Training antes de conectar. |
| Elite (Suito, Direto, Rivo, Justo) | Una respuesta en el foro de Elite dice que sus rodillos interactivos usan ANT+ FE-C y Bluetooth FTMS; la [ficha técnica del Rivo](https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf) indica FTMS (tras una actualización de firmware). | No | Empareja dentro de la aplicación, no en los ajustes Bluetooth del móvil. Mantén el firmware al día con My E-Training y aleja otros dispositivos Bluetooth durante la calibración. |
| Saris (H3, H3 Plus, MP1) | [La página del H3 en Saris](https://saris.com/products/h3-direct-drive-smart-trainer) dice que el H3 se conecta con ANT+ FE-C y Bluetooth FTMS a la vez. No encontramos ninguna mención de FTMS para el MP1. | No | Saris dice que el H3 recibe actualizaciones de firmware por el aire desde un dispositivo Bluetooth: haz la actualización antes de tu primera salida y cierra otras aplicaciones que puedan retener el rodillo. |
| Wattbike (Atom, AtomX) | Wattbike dice que el Atom funciona con cualquier aplicación ANT+ FE-C o Bluetooth FTMS. La [guía de aplicaciones de terceros](https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627) cubre el AtomX. | No | Elige el ID que aparece en la pantalla táctil de la bici. Wattbike advierte de que la aplicación que se conecta la última controla la bici, así que cierra antes la aplicación Hub. |
| JetBlack (Victory, Volt) | La [página de soporte del Victory](https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi) de JetBlack describe el emparejamiento Bluetooth; no menciona FTMS, pero análisis independientes informan de FTMS en el Victory. No verificamos el Volt. | No | Cierra por completo la aplicación JetBlack Trainer antes de conectar nada más. Usa Bluetooth, no wifi, para OpenRadlr. |
| Van Rysel (D500, D100) | Las fichas de producto de Decathlon dan al D500 Bluetooth FTMS y ANT+. | D500 | [Decathlon recomienda](https://support.decathlon.co.uk/van-rysel-d500-d900) la aplicación OneLap Fit para la configuración y las actualizaciones; ciérrala antes de pedalear. |
| Otras | Busca «Bluetooth FTMS» o «Bluetooth Cycling Power» en la ficha técnica. | – | Actualiza el firmware y cierra cualquier otra aplicación que pueda retener el rodillo. |

## Por qué lo primero es «cierra la otra aplicación»

Un rodillo acepta una sola conexión Bluetooth que lo controle. Si Zwift, la aplicación del fabricante en el móvil o un ciclocomputador siguen conectados, OpenRadlr puede conectarse y no recibir datos. El síntoma habitual es «conectado, pero 0 W». Cierra la otra aplicación, espera unos segundos y vuelve a conectar. Algunos rodillos permiten una segunda conexión solo para leer datos, por eso la aplicación de la marca suele poder quedarse abierta en modo pasivo, pero en caso de duda, ciérrala.

Si la potencia sigue en cero: mira el LED o la pantalla del rodillo para ver si cree estar conectado, apágalo y vuelve a encenderlo, y abre el *Diagnóstico de dispositivos* para ver qué servicios se encontraron. Algunos rodillos informan de la potencia solo a través de Cycling Power, algo que OpenRadlr gestiona.

## Mandos, frecuencia cardiaca y medidores de potencia

- **Mandos.** Los mandos Zwift Click, Play y Ride y los dispositivos OpenBikeControl cambian de marcha, de carril y manejan los menús. El Zwift Click v2 está verificado; Play y Click v1 no están probados. Empareja con *Mando*.
- **Frecuencia cardiaca.** Cualquier banda de frecuencia cardiaca Bluetooth funciona, y sus datos se quedan en tu dispositivo. Muchos rodillos también pueden retransmitir la frecuencia cardiaca.
- **Un medidor de potencia en un rodillo clásico.** Un medidor de potencia Bluetooth en tu bici te permite jugar con un rodillo no inteligente. Obtienes tu potencia, pero no control de la resistencia, así que el rodillo no puede seguir las pendientes ni mantener objetivos ERG.
- **¿Sin rodillo?** La pantalla de inicio tiene un rodillo simulado: fija tu potencia con las teclas de flecha y prueba la isla.

## Marchas sin cambio de marchas

El Zwift Cog es un piñón pasivo. El cambio de marcha virtual de OpenRadlr funciona con el estándar FTMS: cambia la resistencia que aplica el rodillo, de modo que un montaje de una sola velocidad obtiene 24 marchas en cualquier rodillo FTMS en modo simulación. Indicas tu marcha real una vez en la pantalla de configuración.

¿Funciona tu rodillo, o no? [Abre un issue en GitHub](https://github.com/Lethonium/OpenRadlr/issues) con el texto de *Copiar informe* y lo añadiremos a la lista. Si comparas aplicaciones antes de comprar, mira la página de la [alternativa gratuita a Zwift](/es/alternativa-gratuita-a-zwift/).

<!-- Sources, checked December 2026:
Wahoo: https://www.wahoofitness.com/devices/indoor-cycling/view-all, https://support.wahoofitness.com/hc/en-us/articles/360000456959-KICKR-CORE-smart-trainer-Information-and-FAQ, https://support.wahoofitness.com/hc/en-us/articles/360014828799 (multi-connection note), https://support.wahoofitness.com/hc/en-us/articles/360016826680-KICKR-v5-2020-Firmware-Release-Notes, .../360000219840-KICKR-v4-2018-Firmware-Release-Notes, .../360000217839-KICKR-CORE-Firmware-Release-Notes (FTMS added June 2021)
Tacx/Garmin: https://developer.garmin.com/tacx-trainer/overview, Elite: http://forum.elite-it.com/ (official forum), https://api.elite-it.com/assets/documents/Schede-tecniche/RIVO-2025_EN.pdf, https://www.elite-it.com/en/home-trainers/smart-trainers/rivo-with-zwift-cog-and-click
Saris: https://saris.com/products/h3-direct-drive-smart-trainer
Wattbike: https://wattbike.com/pages/wattbike-faq, https://support.wattbike.com/en-GB/how-to-use-third-party-apps-with-your-wattbike-atomx-2477627
JetBlack: https://support.jetblackcycling.com/how-do-i-connect-my-victory-smart-trainer-to-blue-tooth-apps-and-wifi, https://dcrainmaker.com/2024/11/jetblack-victory-trainer-review.html
Van Rysel: https://www.decathlon.ie/p/338361-216473-interactive-turbo-trainer-d500.html, https://support.decathlon.co.uk/van-rysel-d500-d900
OpenRadlr: docs/devices.md in the repository.
-->
