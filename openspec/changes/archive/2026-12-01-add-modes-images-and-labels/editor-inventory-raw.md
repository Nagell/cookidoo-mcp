# Cookidoo editor inventory: raw captures (recovered)

Recovered on 2026-11-30 from the transcript of the sub-agent "Crawl Cookidoo editor inventory"
(session f20edc17, agent a4258a11, 2026-11-29 22:56–23:35 UTC). The agent hit the usage limit
before writing its report, so this file holds its raw tool results, unedited apart from
unescaping. Values are what the editor offered or sent; "PATCH 200" lines were saved and
accepted. The summary tables are in `editor-inventory.md`.

Recipe used: "COOKIDOO Capture" (01M8MB4S19KVM19CN44Y6EMQYH), on cookidoo.de/de-DE and cookidoo.co.uk/en-GB.

### 2026-11-29 22:57:15 UTC

```text
["CR-SELECT-INPUT | Turbo / Teig kneten / Anbraten / Turbo / Dampfgaren / Pürieren / Erwärmen / Reis kochen"]
```

### 2026-11-29 22:57:36 UTC

```text
["[H] Turbo|Teig kneten|Anbraten|Turbo|Dampfgaren|Pürieren|Erwärmen|Reis kochen","[H] 0.5 Sek.|0.5 Sek.|1 Sek.|2 Sek.","[H] AUS|37°|40°|45°|50°|55°|60°|65°|70°|75°|80°|85°|90°|95°|98°|100°|105°|110°|115°|120°|140°|145°|150°|155°|160°|Varoma","[H] 0.5|1|1.5|2|2.5|3|3.5|4|4.5|5|5.5|6|6.5|7|7.5|8|8.5|9|9.5|10|Linkslauf|Normal","[H] im Varoma|im Varoma|im Gareinsatz|in beidem","[H] 3 x|1 x|2 x|3 x|4 x|5 x|6 x|7 x|8 x|9 x"]
```

### 2026-11-29 22:58:30 UTC

```text
browning=Anbraten[H]
 turbo=Turbo[H]
 steaming=Dampfgaren[H]
 blend=Pürieren[H]
 warm_up=Erwärmen[H]
 rice_cooker=Reis kochen[H]"
 1=1 Sek.[H]
 2=2 Sek.[H]"
"temperature: OFF=AUS[*]
 140=140°[H]
 145=145°[H]
 150=150°[H]
 155=155°[H]
 160=160°[H]
 varoma=Varoma[H]"
 SimmeringBasket=im Gareinsatz[H]
 VaromaAndSimmeringBasket=in beidem[H]"
"pulse-count: 1=1 x[H]
 2=2 x[H]
 4=4 x[H]
 5=5 x[H]
 6=6 x[H]
 7=7 x[H]
 8=8 x[H]
 9=9 x[H]"
```

### 2026-11-29 22:59:27 UTC

```text
["number v=99 min= max= step= ml=-1 valid=true","number v=75 min= max= step= ml=-1 valid=true","text v= min= max= step= ml=-1 valid=true"]
```

### 2026-11-29 23:00:54 UTC

```text
4 50 -> ["99",""]
9 30 -> ["99",""]
10 30 -> ["99",""]
15 30 -> ["99",""]
30 30 -> ["99",""]
60 30 -> ["99",""]
98 30 -> ["99",""]
```

### 2026-11-29 23:01:37 UTC

```text
4 50 -> Error: locator.fill: Error: Cannot type text into input[type=number]
4 55 -> Error: locator.fill: Error: Cannot type text into input[type=number]
9 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
10 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
15 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
30 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
60 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
98 30 -> Error: locator.fill: Error: Cannot type text into input[type=number]
99 0 -> Error: locator.fill: Error: Cannot type text into input[type=number]
0 0 -> Error: locator.fill: Error: Cannot type text into input[type=number]
0 1 -> Error: locator.fill: Error: Cannot type text into input[type=number]
```

### 2026-11-29 23:02:18 UTC

```text
4 50 -> ["4","50"]
4 55 -> ["4","50"]
9 30 -> ["9","30"]
10 30 -> ["10","30"]
15 30 -> ["15","30"]
30 30 -> ["30",""]
60 30 -> ["60",""]
98 30 -> ["98",""]
99 0 -> ["99",""]
0 0 -> ["0","0"]
0 1 -> ["","1"]
```

### 2026-11-29 23:03:16 UTC

```text
5 20 -> ["5",""]
5 40 -> ["5","30"]
19 30 -> ["19","30"]
20 30 -> ["20",""]
25 30 -> ["25",""]
29 30 -> ["29",""]
0 59 -> ["","59"]
0 75 -> ["","59"]
1 5 -> ["1",""]
0 0 -> ["0","0"]
```

### 2026-11-29 23:04:25 UTC

```text
"ok"
"[{"method":"PATCH","url":"/created-recipes/de-DE/01M8MB4S19KVM19CN44Y6EMQYH","status":200,"body":"{"instructions":[{"type":"STEP","text":"Teig kneten /1 Min. 30 Sek.","annotations":[{"type":"MODE","name":"dough","data":{"time":90},"position":{"offset":0,"length":28}}]},{"type":"STEP","text":"Turbo /0.5 Sek.","annotations":[{"type":"MODE","name":"turbo","data":{"time":0.5,"pulseCount":3},"position":{"offset":0,"length":16}}]},{"type":"STEP","text":"Anbraten ","annotations":[{"type":"MODE","name":"browning","data":{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"},"position":{"offset":0,"length":10}}]},{"type":"STEP","text":"Anbraten ","annotations":[{"type":"MODE","name":"browning","data":{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Intense"},"position":{"offset":0,"length":10}}]},{"type":"STEP","text":"Turbo /1 Sek.","annotations":[{"type":"MODE","name":"turbo","data":{"time":1,"pulseCount":1},"position":{"offset":0,"length":14}}]},{"type":"STEP","text":"Dampfgaren /75 Min.","annotations":[{"type":"MODE","name":"steaming","data":{"speed":"3","direction":"CW","time":4500,"accessory":"VaromaAndSimmeringBasket"},"position":{"offset":0,"length":20}}]},{"type":"STEP","text":"Pürieren /30 Sek. Erwärmen /70°C","annotations":[{"type":"MODE","name":"blend","data":{"speed":"6.5","time":30},"position":{"offset":0,"length":18}},{"type":"MODE","name":"warm_up","data":{"speed":"1","temperature":{"value":"70","unit":"C"}},"position":{"offset":19,"length":15}}]},{"type":"STEP","text":"Reis kochen ","annotations":[{"type":"MODE","name":"rice_cooker","data":{},"position":{"offset":0,"length":13}}]},{"type":"STEP","text":"100g Wasser 200 g Mehl Erwärmen /70°C /Stufe 10","annotations":[{"type":"INGREDIENT","data":{"description":"100g Wasser"},"position":{"offset":0,"length":11}},{"type":"INGREDIENT","data":{"description":"200 g Mehl"},"position":{"offset":12,"length":10}},{"type":"MODE","name":"warm_up","data":{"speed":"soft","temperature":{"value":"70","unit":"C"}},"position":{"offset":23,"length":15}},{"type":"TTS","data":{"speed":"10","direction":"CCW"},"position":{"offset":39,"length":10}}]}]}"}]"
```

### 2026-11-29 23:07:31 UTC

```text
99 0 -> ["20",""]
6 0 -> ["6",""]
4 0 -> ["4",""]
3 30 -> ["3","30"]
3 5 -> ["3",""]
0 30 -> ["","30"]
0 0 -> ["","0"]
```

### 2026-11-29 23:08:09 UTC

```text
19 59 -> ["19","30"]
20 30 -> ["20",""]
0 1 -> ["","1"]
0 0 -> ["","0"]
```

### 2026-11-29 23:09:11 UTC

```text
99 0 -> ["30",""]
21 0 -> ["21",""]
15 30 -> ["15","30"]
5 20 -> ["5",""]
1 15 -> ["1","10"]
0 30 -> ["","30"]
0 1 -> ["","1"]
```

### 2026-11-29 23:09:49 UTC

```text
29 30 -> ["29",""]
30 30 -> ["30",""]
temperature: OFF=AUS[H], 37=37°[H], 40=40°[H], 45=45°[H], 50=50°[H], 55=55°[H], 60=60°[H], 65=65°[H], 70=70°[H], 75=75°[H], 80=80°[H], 85=85°[H], 90=90°[H], 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°, 145=145°, 150=150°, 155=155°, 160=160°[*], varoma=Varoma[H]
browning-power: Gentle[*], Intense
```

### 2026-11-29 23:10:08 UTC

```text
"ok"
speed: soft, 0.5, 1, 1.5, 2, 2.5, 3[*], 3.5, 4, 4.5, 5, 5.5[H], 6[H], 6.5[H], 7[H], 7.5[H], 8[H], 8.5[H], 9[H], 9.5[H], 10[H]
direction: CCW=Linkslauf, CW=Normal[*]
accessory: Varoma=im Varoma, SimmeringBasket=im Gareinsatz, VaromaAndSimmeringBasket=in beidem[*]
```

### 2026-11-29 23:10:24 UTC

```text
999 0 -> ["99",""]
99 30 -> ["99",""]
60 30 -> ["60",""]
0 1 -> ["","1"]
0 59 -> ["","59"]
```

### 2026-11-29 23:10:52 UTC

```text
"ok"
mode: dough=Teig kneten[H*], browning=Anbraten[H], turbo=Turbo[H], steaming=Dampfgaren[H], blend=Pürieren[H], warm_up=Erwärmen[H], rice_cooker=Reis kochen[H]
temperature: OFF=AUS[H], 37=37°[H], 40=40°[H], 45=45°[H], 50=50°[H], 55=55°[H], 60=60°[H], 65=65°[H], 70=70°[H], 75=75°[H], 80=80°[H], 85=85°[H], 90=90°[H], 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H*], varoma=Varoma[H]
speed: soft[H], 0.5[H], 1[H], 1.5[H], 2[H], 2.5[H], 3[H*], 3.5[H], 4[H], 4.5[H], 5[H], 5.5[H], 6[H], 6.5[H], 7[H], 7.5[H], 8[H], 8.5[H], 9[H], 9.5[H], 10[H]
direction: CCW=Linkslauf[H], CW=Normal[H*]
```

### 2026-11-29 23:11:21 UTC

```text
"ok"
temperature: OFF=AUS[H], 37=37°[H], 40=40°[H], 45=45°[H], 50=50°[H], 55=55°[H], 60=60°[H], 65=65°[H], 70=70°[H], 75=75°[H], 80=80°[H], 85=85°[H], 90=90°[H], 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H*], varoma=Varoma[H]
speed: soft[H], 0.5[H], 1[H], 1.5[H], 2[H], 2.5[H], 3[H], 3.5[H], 4[H], 4.5[H], 5[H], 5.5[H], 6, 6.5[*], 7, 7.5, 8, 8.5[H], 9[H], 9.5[H], 10[H]
direction: CCW=Linkslauf[H], CW=Normal[H*]
```

### 2026-11-29 23:11:33 UTC

```text
999 0 -> ["5",""]
4 0 -> ["4",""]
3 30 -> ["3","30"]
1 15 -> ["1","10"]
0 1 -> ["","10"]
```

### 2026-11-29 23:12:01 UTC

```text
0 15 -> ["","15"]
0 9 -> ["","10"]
4 50 -> ["4","50"]
5 30 -> ["5",""]
```

### 2026-11-29 23:12:35 UTC

```text
"ok"
number: number:5, number:
temperature: OFF=AUS[H], 37=37°, 40=40°, 45=45°, 50=50°, 55=55°, 60=60°, 65=65°, 70=70°[*], 75=75°, 80=80°, 85=85°, 90=90°, 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma[H]
speed: soft, 0.5[H], 1[*], 1.5[H], 2, 2.5[H], 3[H], 3.5[H], 4[H], 4.5[H], 5[H], 5.5[H], 6[H], 6.5[H], 7[H], 7.5[H], 8[H], 8.5[H], 9[H], 9.5[H], 10[H]
direction: CCW=Linkslauf[H], CW=Normal[H*]
```

### 2026-11-29 23:14:14 UTC

```text
"ok"
"[{"method":"PATCH","url":"/created-recipes/de-DE/01M8MB4S19KVM19CN44Y6EMQYH","status":200,"body":"{"totalTime":0,"prepTime":0,"yield":{"value":2.75,"unitText":"cup"}}"}]"
```

### 2026-11-29 23:15:21 UTC

```text
"ok"
"[{"method":"PATCH","url":"/created-recipes/de-DE/01M8MB4S19KVM19CN44Y6EMQYH","status":200,"body":"{"totalTime":1800,"prepTime":4500,"yield":{"value":2.75,"unitText":"cup"}}"}]"
```

### 2026-11-29 23:15:39 UTC

```text
["CR-TEXT-FIELD  ml=500 ph= v=200 g Mehl","CR-TEXT-FIELD  ml=500 ph= v=100g Wasser","CR-TEXT-FIELD  ml=5000 ph= v=Teig kneten /1 Min. 30 Sek.","CR-TEXT-FIELD  ml=5000 ph= v=Turbo /0.5 Sek.","CR-TEXT-FIELD  ml=5000 ph= v=Anbraten ","CR-TEXT-FIELD  ml=5000 ph= v=Anbraten ","CR-TEXT-FIELD  ml=5000 ph= v=Turbo /1 Sek.","CR-TEXT-FIELD  ml=5000 ph= v=Dampfgaren /75 Min.","CR-TEXT-FIELD  ml=5000 ph= v=Pürieren /30 Sek. Erwärmen /70°C","CR-TEXT-FIELD  ml=5000 ph= v=Reis kochen ","CR-TEXT-FIELD  ml=5000 ph= v=100g Wasser 200 g Mehl Erwärmen /70°C 9"]
```

### 2026-11-29 23:17:14 UTC

```text
"ok"
"[{"method":"PATCH","url":"/created-recipes/de-DE/01M8MB4S19KVM19CN44Y6EMQYH","status":200,"body":"{"tools":["TM6"]}"}]"
```

### 2026-11-29 23:18:11 UTC

```text
"ok"
mode: dough=Teig kneten[H*], browning=Anbraten[H], turbo=Turbo[H], steaming=Dampfgaren[H], blend=Pürieren[H], warm_up=Erwärmen[H], rice_cooker=Reis kochen[H]
temperature: OFF=AUS, 37=37°, 40=40°, 45=45°, 50=50°, 55=55°, 60=60°, 65=65°, 70=70°, 75=75°, 80=80°, 85=85°, 90=90°, 95=95°, 98=98°, 100=100°, 105=105°, 110=110°, 115=115°, 120=120°[*], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma
speed: soft, 0.5, 1, 1.5, 2[*], 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10
direction: CCW=Linkslauf[*], CW=Normal
```

### 2026-11-29 23:19:12 UTC

```text
"PATCH 200
  "Teig kneten /1 Min. 30 Sek." :: MODE/dough{"time":90}@0+28
  "Turbo /0.5 Sek." :: MODE/turbo{"time":0.5,"pulseCount":3}@0+16
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"}@0+10
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Intense"}@0+10
  "Turbo /1 Sek." :: MODE/turbo{"time":1,"pulseCount":1}@0+14
  "Dampfgaren /75 Min." :: TTS{"speed":"3","direction":"CW","time":4500,"temperature":{"value":"varoma","unit":"C"}}@0+20
  "Pürieren /30 Sek. Erwärmen /70°C" :: MODE/blend{"speed":"6.5","time":30}@0+18 ; MODE/warm_up{"speed":"1","temperature":{"value":"70","unit":"C"}}@19+15
  "Reis kochen " :: MODE/rice_cooker{}@0+13
  "100g Wasser 200 g Mehl Erwärmen /70°C 99 Min./Varoma//Stufe 2" :: MODE/warm_up{"speed":"soft","temperature":{"value":"70","unit":"C"}}@23+15 ; TTS{"speed":"2","direction":"CCW","time":5940,"temperature":{"value":"varoma","unit":"C"}}@39+24"
```

### 2026-11-29 23:20:06 UTC

```text
"ok"
mode: dough=Teig kneten[*], browning=Anbraten[H], turbo=Turbo, steaming=Dampfgaren[H], blend=Pürieren, warm_up=Erwärmen, rice_cooker=Reis kochen
```

### 2026-11-29 23:20:23 UTC

```text
"ok"
99 0 -> ["20",""]
0 1 -> ["","1"]
```

### 2026-11-29 23:20:42 UTC

```text
"ok"
mode: dough=Teig kneten, browning=Anbraten[H], turbo=Turbo[*], steaming=Dampfgaren[H], blend=Pürieren, warm_up=Erwärmen, rice_cooker=Reis kochen
time: 0.5=0.5 Sek., 1=1 Sek.[*], 2=2 Sek.
pulse-count: 1=1 x[H], 2=2 x[H], 3=3 x[H], 4=4 x[H], 5=5 x[H], 6=6 x[H], 7=7 x[H], 8=8 x[H], 9=9 x[H]
```

### 2026-11-29 23:21:00 UTC

```text
"ok"
mode: dough=Teig kneten, browning=Anbraten[H], turbo=Turbo, steaming=Dampfgaren[H], blend=Pürieren[*], warm_up=Erwärmen, rice_cooker=Reis kochen
temperature: OFF=AUS[H], 37=37°[H], 40=40°[H], 45=45°[H], 50=50°[H], 55=55°[H], 60=60°[H], 65=65°[H], 70=70°[H], 75=75°[H], 80=80°[H], 85=85°[H], 90=90°[H], 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma[H]
speed: soft[H], 0.5[H], 1[H], 1.5[H], 2[H], 2.5[H], 3[H], 3.5[H], 4[H], 4.5[H], 5[H], 5.5[H], 6, 6.5, 7, 7.5, 8, 8.5[H], 9[H], 9.5[H], 10[H]
99 0 -> ["5",""]
0 1 -> ["","10"]
```

### 2026-11-29 23:21:24 UTC

```text
"ok"
mode: dough=Teig kneten, browning=Anbraten[H], turbo=Turbo, steaming=Dampfgaren[H], blend=Pürieren, warm_up=Erwärmen[*], rice_cooker=Reis kochen
temperature: OFF=AUS[H], 37=37°, 40=40°, 45=45°, 50=50°, 55=55°, 60=60°, 65=65°[*], 70=70°, 75=75°, 80=80°, 85=85°, 90=90°, 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma[H]
speed: soft[*], 0.5[H], 1, 1.5[H], 2, 2.5[H], 3[H], 3.5[H], 4[H], 4.5[H], 5[H], 5.5[H], 6[H], 6.5[H], 7[H], 7.5[H], 8[H], 8.5[H], 9[H], 9.5[H], 10[H]
```

### 2026-11-29 23:21:38 UTC

```text
"ok"
999 0 -> ["99",""]
5 20 -> ["5",""]
```

### 2026-11-29 23:22:36 UTC

```text
"ok"
"PATCH 200 {"tools":["TM5"]}"
```

### 2026-11-29 23:23:10 UTC

```text
"ok"
temperature: OFF=AUS, 37=37°, 40=40°, 45=45°, 50=50°, 55=55°, 60=60°, 65=65°, 70=70°, 75=75°, 80=80°, 85=85°, 90=90°, 95=95°, 98=98°, 100=100°, 105=105°, 110=110°, 115=115°, 120=120°, 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma[*]
speed: soft, 0.5, 1, 1.5, 2[*], 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10
direction: CCW=Linkslauf[*], CW=Normal
```

### 2026-11-29 23:23:26 UTC

```text
999 0 -> ["99",""]
5 20 -> ["5",""]
0 1 -> ["","1"]
```

### 2026-11-29 23:23:57 UTC

```text
"ok"
mode: dough=Teig kneten[*], browning=Anbraten[H], turbo=Turbo, steaming=Dampfgaren[H], blend=Pürieren, warm_up=Erwärmen, rice_cooker=Reis kochen
```

### 2026-11-29 23:24:14 UTC

```text
"ok"
mode: dough=Teig kneten, browning=Anbraten[H], turbo=Turbo[*], steaming=Dampfgaren[H], blend=Pürieren, warm_up=Erwärmen, rice_cooker=Reis kochen
time: 0.5=0.5 Sek., 1=1 Sek.[*], 2=2 Sek.
pulse-count: 1=1 x[H], 2=2 x[H], 3=3 x[H], 4=4 x[H], 5=5 x[H], 6=6 x[H], 7=7 x[H], 8=8 x[H], 9=9 x[H]
```

### 2026-11-29 23:25:35 UTC

```text
"ok"
"PATCH 200
  "Teig kneten /1 Min. 30 Sek." :: MODE/dough{"time":90}@0+28
  "Turbo /0.5 Sek." :: MODE/turbo{"time":0.5,"pulseCount":3}@0+16
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"}@0+10
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Intense"}@0+10
  "Turbo /1 Sek." :: MODE/turbo{"time":1}@0+14
  "Dampfgaren /75 Min." :: TTS{"speed":"3","direction":"CW","time":4500,"temperature":{"value":"varoma"}}@0+20
  "Pürieren /30 Sek. Erwärmen /70°C" :: MODE/blend{"speed":"6.5","time":30}@0+18 ; MODE/warm_up{"speed":"1","temperature":{"value":"70","unit":"C"}}@19+15
  "Reis kochen " :: MODE/rice_cooker{}@0+13
  "100g Wasser 200 g Mehl Erwärmen /70°C 99 Min./Varoma//Stufe 2" :: MODE/warm_up{"speed":"soft","temperature":{"value":"70","unit":"C"}}@23+15 ; TTS{"speed":"2","direction":"CCW","time":5940,"temperature":{"value":"varoma"}}@39+24"
```

### 2026-11-29 23:26:17 UTC

```text
"ok"
"PATCH 200 {"tools":["TM7"]}"
```

### 2026-11-29 23:27:13 UTC

```text
"ok"
"PATCH 200
  "Teig kneten /1 Min. 30 Sek." :: MODE/dough{"time":90}@0+28
  "Turbo /0.5 Sek." :: MODE/turbo{"time":0.5,"pulseCount":3}@0+16
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"}@0+10
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Intense"}@0+10
  "Turbo /1 Sek." :: MODE/turbo{"time":1}@0+14
  "Dampfgaren /75 Min." :: MODE/steaming{"speed":"3","direction":"CW","time":4500,"accessory":"VaromaAndSimmeringBasket"}@0+20
  "Pürieren /30 Sek. Erwärmen /70°C" :: MODE/blend{"speed":"6.5","time":30}@0+18 ; MODE/warm_up{"speed":"1","temperature":{"value":"70","unit":"C"}}@19+15
  "Reis kochen " :: MODE/rice_cooker{}@0+13
  "100g Wasser 200 g Mehl Erwärmen /70°C 99 Min./Varoma//Stufe 2" :: MODE/warm_up{"speed":"soft","temperature":{"value":"70","unit":"C"}}@23+15 ; MODE/steaming{"speed":"2","direction":"CCW","time":5940,"accessory":"Varoma"}@39+24"
```

### 2026-11-29 23:28:23 UTC

```text
"https://cookidoo.co.uk/created-recipes/en-GB/01M8MB4S19KVM19CN44Y6EMQYH/edit"
```

### 2026-11-29 23:28:44 UTC

```text
"https://cookidoo.co.uk/created-recipes/en-GB/01M8MB4S19KVM19CN44Y6EMQYH/edit/ingredients-and-preparation-steps?active=steps"
```

### 2026-11-29 23:28:59 UTC

```text
"ok"
mode: dough=Dough, browning=Browning, turbo=Turbo, steaming=Steaming[*], blend=Blend, warm_up=Warm Up, rice_cooker=Rice Cooker
number: number:99, number:
time: 0.5=0.5 sec[H*], 1=1 sec[H], 2=2 sec[H]
temperature: OFF[H], 37=37°[H], 40=40°[H], 45=45°[H], 50=50°[H], 55=55°[H], 60=60°[H], 65=65°[H], 70=70°[H], 75=75°[H], 80=80°[H], 85=85°[H], 90=90°[H], 95=95°[H], 98=98°[H], 100=100°[H], 105=105°[H], 110=110°[H], 115=115°[H], 120=120°[H], 140=140°[H], 145=145°[H], 150=150°[H], 155=155°[H], 160=160°[H], varoma=Varoma[H]
speed: soft, 0.5, 1, 1.5, 2[*], 2.5, 3, 3.5, 4, 4.5, 5, 5.5[H], 6[H], 6.5[H], 7[H], 7.5[H], 8[H], 8.5[H], 9[H], 9.5[H], 10[H]
direction: CCW=Reverse[*], CW=Normal
accessory: Varoma=in Varoma[*], SimmeringBasket=in simmering basket, VaromaAndSimmeringBasket=in both
browning-power: Gentle, Intense
pulse-count: 1=1 x[H], 2=2 x[H], 3=3 x[H], 4=4 x[H], 5=5 x[H], 6=6 x[H], 7=7 x[H], 8=8 x[H], 9=9 x[H]
text: text:
```

### 2026-11-29 23:34:53 UTC

```text
"ok"
"https://cookidoo.co.uk/created-recipes/en-GB/01M8MB4S19KVM19CN44Y6EMQYH/edit"
"PATCH 200
  "Teig kneten /1 Min. 30 Sek." :: MODE/dough{"time":90}@0+28
  "Turbo /0.5 Sek." :: MODE/turbo{"time":0.5,"pulseCount":3}@0+16
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"}@0+10
  "Anbraten " :: MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Intense"}@0+10
  "Turbo /1 Sek." :: MODE/turbo{"time":1}@0+14
  "Dampfgaren /75 Min." :: MODE/steaming{"speed":"3","direction":"CW","time":4500,"accessory":"VaromaAndSimmeringBasket"}@0+20
  "Pürieren /30 Sek. Erwärmen /70°C" :: MODE/blend{"speed":"6.5","time":30}@0+18 ; MODE/warm_up{"speed":"1","temperature":{"value":"70","unit":"C"}}@19+15
  "Reis kochen " :: MODE/rice_cooker{}@0+13
  "100g Wasser 200 g Mehl Erwärmen /70°C 99 Min./Varoma//Stufe 2" :: MODE/warm_up{"speed":"soft","temperature":{"value":"70","unit":"C"}}@23+15 ; MODE/steaming{"speed":"2","direction":"CCW","time":5940,"accessory":"Varoma"}@39+24
  "1 min 30 sec/100°C//speed  Dough /2 min Turbo /1 sec Browning  Steaming /20 min Blend /30 sec Warm Up /70°C Rice Cooker " :: TTS{"speed":"soft","direction":"CCW","time":90,"temperature":{"value":"100","unit":"C"}}@0+28 ; MODE/dough{"time":120}@29+13 ; MODE/turbo{"time":1,"pulseCount":1}@43+13 ; MODE/browning{"temperature":{"value":"160","unit":"C"},"time":600,"power":"Gentle"}@57+10 ; MODE/steaming{"speed":"1","direction":"CW","time":1200,"accessory":"Varoma"}@68+17 ; MODE/blend{"speed":"7","time":30}@86+14 ; MODE/warm_up{"speed":"soft","temperature":{"value":"70","unit":"C"}}@101+14 ; MODE/rice_cooker{}@116+13"
```
