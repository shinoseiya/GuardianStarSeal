export const location = { lat: 35.45, lon: 139.64, name: '横浜付近' };
export const seasons = {
  spring: { name:'春', date:'2025-03-29', sky:'しし座・おとめ座・うしかい座', mark:'♌' },
  summer: { name:'夏', date:'2025-06-25', sky:'さそり座・こと座・はくちょう座', mark:'♏' },
  autumn: { name:'秋', date:'2025-09-22', sky:'ペガスス座・アンドロメダ座', mark:'✧' },
  winter: { name:'冬', date:'2025-12-20', sky:'オリオン座・おうし座・ふたご座', mark:'⟐' }
};
export const config = {
  duration: 210, referenceDuration: 210, visualMagnitude: 4, maxMagnitude: 5, radius: 76, eye: 2.4,
  warning: 3.8, grace: 11.5, impactGrace: 7, firstWarning: 4, warningIntervals:[15,13], regularEnd: 176, maxActive:3,
  yawSpeed: 79, pitchSpeed: 56, tapAngle: 2, tiltSensitivity:1.36, tiltDeadZone:.55, tiltResponse:9,
  pitchBounds:[-21,89], fov:72, lowQualityDpr:1, highQualityDpr:1.8, shotInterval:.113, boltSpeed:470,
  alignment: { yaw:7, pitch:6, rms:.127, perStar:.165, fraction:.75, minimum:2, hold:1.1, grace:.10, aperture:.91, raised:1 },
  tower: { max:100, stages:[75,50,25,1], influence:6, distance:58, gem:11 },
  enemies: [
    { name:'通常型', hp:5, flight:11, dmg:46, size:.83, color:'#ff914e' },
    { name:'高速型', hp:3, flight:8, dmg:36, size:.64, color:'#82d8ff' },
    { name:'高耐久型', hp:8, flight:12, dmg:56, size:1.07, color:'#c294ff' },
    { name:'大型型', hp:11, flight:15, dmg:70, size:1.5, color:'#ff6042' }
  ],
  boss: { at:165, warning:5, hp:45, hpReduction:30, damage:80, damageReduction:55, flight:23, color:'#fd4c47', minHeight:8 },
  eventCount:[1,3], eventWindow:[48,144], eventGap:25,
  scores:{ kill:95, repeatKill:0, seal:620, early:260, bossKill:650, bossSeal:2300, hp:2, event:100 },
  limits:{ damage:2.5, ward:.48, slow:.32, hold:.44, speed:.75, extra:.45, aim:15, fire:.32, grace:6, regen:.8, tracking:.65, pierce:.5 }
};
export const blessings = {
  Ori:['狩人','魔法弾の威力上昇','night','damage',.32],
  Tau:['牡牛','最も傷ついた塔を回復','instant','healOne',27],
  Gem:['双子','時々、魔法弾を追加発射','night','extra',.25],
  CMa:['忠犬','タップの命中範囲拡大','night','aim',10],
  CMi:['小犬','魔法弾の飛翔速度上昇','night','speed',.32],
  Aur:['御者','魔法弾の追尾性能向上','night','tracking',.55],
  Leo:['獅子','魔法弾の威力が一時上昇','timed','damage',.95,24],
  Vir:['乙女','4本の塔を少し回復','instant','healAll',12],
  Boo:['牧人','塔への被ダメージ軽減','night','ward',.17],
  UMa:['大熊','塔の防御力上昇','night','ward',.14],
  UMi:['小熊','重ね合わせの維持時間短縮','night','hold',.22],
  Sco:['蠍','魔物の飛行速度低下','night','slow',.22],
  Sgr:['射手','魔法弾の威力と貫通性能上昇','night','pierce',.44],
  Lyr:['竪琴','次の襲来までの猶予延長','night','grace',3.2],
  Cyg:['白鳥','塔の耐久値がゆっくり回復','night','regen',.42],
  Aql:['大鷲','魔法弾の飛翔速度上昇','night','speed',.34],
  Peg:['天馬','魔法弾の連射間隔短縮','night','fire',.25],
  And:['王女','塔への被ダメージ軽減','night','ward',.18],
  Cas:['女王','結界再構築の維持時間短縮','night','hold',.25],
  Per:['英雄','魔物への追加ダメージ','night','damage',.27],
  Ari:['白羊','最も傷ついた塔を回復','instant','healOne',18],
  Cep:['王','4本の塔を少し回復','instant','healAll',8]
};
export const events = {
  shower:{ name:'大流星群', desc:'複数の星座結界から続けて襲来する', duration:13 },
  frenzy:{ name:'魔力の暴走', desc:'新たな魔物の耐久力が上がる', duration:14, health:1.38 },
  resonance:{ name:'結界の共鳴', desc:'封印得点と加護の効果が上がる', duration:17, scale:1.25 },
  silence:{ name:'魔力の静寂', desc:'新たな魔物の発生が止まる', duration:13 },
  chain:{ name:'結界の連鎖破損', desc:'近くの星座結界が順番に破損する', duration:14, delay:4.2 },
  blessing:{ name:'星の祝福', desc:'魔法弾の攻撃力が上がる', duration:16, damage:.56 }
};
