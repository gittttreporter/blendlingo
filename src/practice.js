/* ==================== HANDS-ON LESSONS ====================
   One per module. A task is done in the real 3D editor and checked against the scene, not against key presses,
   so any way that leads to the result counts.

   scene: starting point, see Editor.setScene(). ghosts are the green outlines to match.
   goals: done one after another. done(ed) checks the scene, `do` is one solution. It is used for hints,
          for "Show solution", and by the tests, which play it with a real keyboard and mouse.
   long:  too long for quick sessions (daily challenge, quick practice, boss). */
const PRACTICE_LESSONS = (() => {
    const near = (a, b, tolerance = 0.25) => Math.abs(a - b) <= tolerance;
    /** The one selected face, if it points in the given direction. */
    const facing = (ed, dir) => {
        const faces = ed.mode === 'EDIT' ? [...ed.selectedFaces()] : [];
        return faces.length === 1 && Mesh.dot(Mesh.faceNormal(ed.mesh, faces[0]), dir) > 0.9;
    };
    const UP = [0, 0, 1], FRONT = [0, -1, 0];
    const cube = (o = {}) => ({ type: 'cube', ...o });
    const task = (prompt, scene, goals, extra = {}) => ({ type: 'task', prompt, scene, goals, ...extra });
    const T = (ro, en, de, fr) => ({ ro, en, de, fr });

    return {
        m1: {
            id: 'm1_p', main: true, xp: 60, title: T('Practică 3D: Navigare', '3D Practice: Navigation', '3D-Praxis: Navigation', 'Pratique 3D : Navigation'),
            steps: [
                task(T('Uită-te în jurul cubului.', 'Take a look around the cube.', 'Sieh dich um den Würfel herum um.', 'Faites le tour du cube.'), {}, [
                    { text: T('Rotește vederea', 'Orbit the view', 'Ansicht drehen', 'Tournez la vue'), do: [{ orbit: [130, 40] }], done: ed => ed.did('orbit') },
                    { text: T('Deplasează vederea în lateral', 'Pan the view sideways', 'Ansicht zur Seite verschieben', 'Déplacez la vue sur le côté'), do: [{ pan: [90, 0] }], done: ed => ed.did('pan') },
                    { text: T('Apropie-te cu zoom', 'Zoom', 'Zoomen', 'Zoomez'), do: [{ zoom: 0.7 }], done: ed => ed.did('zoom') }
                ]),
                task(T('Verifică obiectul din toate părțile.', 'Check the object from every side.', 'Prüfe das Objekt von allen Seiten.', 'Vérifiez l’objet sous tous les angles.'), { objects: [{ type: 'cone' }] }, [
                    { text: T('Privește de sus', 'Look from the top', 'Von oben ansehen', 'Vue de dessus'), do: ['Numpad 7'], done: ed => ed.did('view', e => e.from === 'top') },
                    { text: T('Privește din față', 'Look from the front', 'Von vorne ansehen', 'Vue de face'), do: ['Numpad 1'], done: ed => ed.did('view', e => e.from === 'front') },
                    { text: T('Privește din dreapta', 'Look from the right', 'Von rechts ansehen', 'Vue de droite'), do: ['Numpad 3'], done: ed => ed.did('view', e => e.from === 'right') }
                ]),
                task(T('Cubul selectat e departe. Găsește-l!', 'The selected cube is far away. Find it!', 'Der ausgewählte Würfel ist weit weg. Finde ihn!', 'Le cube sélectionné est loin. Trouvez-le !'),
                    { objects: [cube({ loc: [9, 7, 0] })], view: { dist: 34 } }, [
                        { text: T('Încadrează selecția', 'Frame the selection', 'Auswahl fokussieren', 'Cadrez la sélection'), do: ['Numpad .'], done: ed => ed.did('frameSelected') },
                        { text: T('Treci pe vedere ortografică', 'Switch to orthographic', 'Auf orthografisch umschalten', 'Passez en orthographique'), do: ['Numpad 5'], done: ed => ed.did('ortho', e => e.on) }
                    ])
            ]
        },
        m2: {
            id: 'm2_p', main: true, xp: 100, title: T('Practică 3D: Transformări', '3D Practice: Transforms', '3D-Praxis: Transformationen', 'Pratique 3D : Transformations'),
            steps: [
                task(T('Mută cubul peste conturul verde.', 'Move the cube onto the green outline.', 'Bewege den Würfel auf den grünen Umriss.', 'Placez le cube sur le contour vert.'), { ghosts: [cube({ loc: [3, 0, 0] })] }, [
                    { text: T('3 metri pe axa X (roșie)', '3 metres along X (red)', '3 Meter entlang X (rot)', '3 mètres sur X (rouge)'), do: ['G', 'X', '3', 'Enter'], done: ed => ed.onGhost(0) }
                ]),
                task(T('Ridică cubul până la conturul verde.', 'Lift the cube up to the green outline.', 'Hebe den Würfel zum grünen Umriss an.', 'Soulevez le cube jusqu’au contour vert.'), { ghosts: [cube({ loc: [0, 0, 2] })] }, [
                    { text: T('2 metri în sus, pe axa Z', '2 metres up, along Z', '2 Meter nach oben, entlang Z', '2 mètres vers le haut, sur Z'), do: ['G', 'Z', '2', 'Enter'], done: ed => ed.onGhost(0) }
                ]),
                task(T('Rotește cubul ca să se potrivească.', 'Rotate the cube to match.', 'Drehe den Würfel, bis er passt.', 'Tournez le cube pour qu’il corresponde.'), { ghosts: [cube({ rot: [0, 0, 45] })] }, [
                    { text: T('45° în jurul axei Z', '45° around Z', '45° um die Z-Achse', '45° autour de Z'), do: ['R', 'Z', '4', '5', 'Enter'], done: ed => ed.onGhost(0) }
                ]),
                task(T('Fă din cub o scândură.', 'Turn the cube into a plank.', 'Mache aus dem Würfel ein Brett.', 'Transformez le cube en planche.'), { ghosts: [cube({ scale: [3, 1, 0.25] })] }, [
                    { text: T('De 3 ori mai lung pe X', '3 times longer on X', '3-mal länger auf X', '3 fois plus long sur X'), do: ['S', 'X', '3', 'Enter'], done: ed => ed.objects.some(o => near(o.scale[0], 3)) },
                    { text: T('Subțire pe Z, până la contur', 'Thin on Z, to match the outline', 'Dünn auf Z, passend zum Umriss', 'Fin sur Z, selon le contour'), do: ['S', 'Z', '0', '.', '2', '5', 'Enter'], done: ed => ed.onGhost(0) }
                ]),
                task(T('Cineva a deranjat cubul. Resetează-l!', 'Someone messed up the cube. Reset it!', 'Jemand hat den Würfel verstellt. Setze ihn zurück!', 'Quelqu’un a déréglé le cube. Réinitialisez-le !'),
                    { objects: [cube({ loc: [2, 1, 1], rot: [20, 35, 50], scale: [1.6, 0.5, 1] })], ghosts: [cube()] }, [
                        { text: T('Poziția înapoi la zero', 'Location back to zero', 'Position auf null', 'Position à zéro'), do: ['Alt+G'], done: ed => ed.objects.some(o => Mesh.len(o.loc) < 0.05) },
                        { text: T('Rotația înapoi la zero', 'Rotation back to zero', 'Rotation auf null', 'Rotation à zéro'), do: ['Alt+R'], done: ed => ed.objects.some(o => Mesh.len(Rot.toEuler(o.rot)) < 1) },
                        { text: T('Scala înapoi la 1', 'Scale back to 1', 'Skalierung auf 1', 'Échelle à 1'), do: ['Alt+S'], done: ed => ed.onGhost(0, 0.1) }
                    ])
            ]
        },
        m3: {
            id: 'm3_p', main: true, xp: 80, title: T('Practică 3D: Modelare', '3D Practice: Modeling', '3D-Praxis: Modellierung', 'Pratique 3D : Modélisation'),
            steps: [
                task(T('Transformă cubul într-un turn.', 'Turn the cube into a tower.', 'Mache aus dem Würfel einen Turm.', 'Transformez le cube en tour.'), { room: [[-1, -1, 3], [1, 1, 3]] }, [
                    { text: T('Intră în Edit Mode', 'Enter Edit Mode', 'In den Edit Mode wechseln', 'Passez en Edit Mode'), do: ['Tab'], done: ed => ed.mode === 'EDIT' },
                    { text: T('Selectează doar fața de sus', 'Select only the top face', 'Nur die obere Fläche auswählen', 'Sélectionnez seulement la face du dessus'), do: ['3', { pick: UP }], done: ed => facing(ed, UP) },
                    { text: T('Extrudează în sus', 'Extrude it upwards', 'Nach oben extrudieren', 'Extrudez vers le haut'), do: ['E', '2', 'Enter'], done: ed => ed.did('extrude', e => e.value > 0.4) }
                ]),
                task(T('Fă o fereastră încastrată în fața cubului.', 'Make a recessed window in the front of the cube.', 'Baue ein vertieftes Fenster in die Vorderseite.', 'Créez une fenêtre encastrée à l’avant du cube.'), { mode: 'EDIT', select: 'FACE' }, [
                    { text: T('Selectează fața din față', 'Select the front face', 'Vordere Fläche auswählen', 'Sélectionnez la face avant'), do: [{ pick: FRONT }], done: ed => facing(ed, FRONT) },
                    { text: T('Fă o margine cu Inset', 'Inset it to get a border', 'Mit Inset einen Rand erzeugen', 'Créez un bord avec Inset'), do: ['I', '0', '.', '3', 'Enter'], done: ed => ed.did('inset', e => e.value > 0.08) },
                    { text: T('Împinge fereastra în interior', 'Push the window inwards', 'Fenster nach innen drücken', 'Poussez la fenêtre vers l’intérieur'), do: ['E', '-', '0', '.', '5', 'Enter'], done: ed => ed.did('extrude', e => e.value < -0.1) }
                ]),
                task(T('Adaugă detalii cu tăieturi circulare.', 'Add detail with loop cuts.', 'Füge Details mit Loop Cuts hinzu.', 'Ajoutez du détail avec des loop cuts.'), { mode: 'EDIT', select: 'EDGE' }, [
                    { text: T('O tăietură de jur împrejur', 'One cut all the way around', 'Ein Schnitt rundherum', 'Une coupe tout autour'), do: ['Ctrl+R', { pick: [1, -1, 0] }, 'Enter'], done: ed => ed.did('loopCut') },
                    { text: T('Două tăieturi deodată, în altă direcție', 'Two cuts at once, in another direction', 'Zwei Schnitte auf einmal, andere Richtung', 'Deux coupes d’un coup, dans une autre direction'), do: ['Ctrl+R', '2', { pick: [1, 0, 1] }, 'Enter'], done: ed => ed.did('loopCut', e => e.cuts >= 2) }
                ]),
                task(T('Teșește toate muchiile cubului.', 'Bevel every edge of the cube.', 'Schräge alle Kanten des Würfels ab.', 'Chanfreinez toutes les arêtes du cube.'), { objects: [cube({ sel: [] })], mode: 'EDIT', select: 'EDGE' }, [
                    { text: T('Selectează tot', 'Select everything', 'Alles auswählen', 'Sélectionnez tout'), do: ['A'], done: ed => ed.sel.size === 12 },
                    { text: T('Teșește cu Bevel', 'Bevel the edges', 'Kanten mit Bevel abschrägen', 'Chanfreinez avec Bevel'), do: ['Ctrl+B', '0', '.', '2', 'Enter'], done: ed => ed.did('bevel', e => e.value > 0.03) && ed.mesh.faces.length >= 26 }
                ])
            ]
        },
        m4: {
            id: 'm4_p', main: true, xp: 80, title: T('Practică 3D: Obiecte', '3D Practice: Objects', '3D-Praxis: Objekte', 'Pratique 3D : Objets'),
            steps: [
                task(T('Pune un cilindru lângă cub.', 'Put a cylinder next to the cube.', 'Stelle einen Zylinder neben den Würfel.', 'Placez un cylindre à côté du cube.'), { ghosts: [{ type: 'cylinder', loc: [3, 0, 0] }] }, [
                    { text: T('Adaugă un cilindru', 'Add a cylinder', 'Zylinder hinzufügen', 'Ajoutez un cylindre'), do: ['Shift+A', { menu: 'Cylinder' }], done: ed => ed.did('add', e => e.type === 'cylinder') },
                    { text: T('Mută-l pe conturul verde', 'Move it onto the green outline', 'Auf den grünen Umriss bewegen', 'Placez-le sur le contour vert'), do: ['G', 'X', '3', 'Enter'], done: ed => ed.onGhost(0) }
                ]),
                task(T('Construiește o stivă de cuburi.', 'Build a stack of cubes.', 'Baue einen Würfelstapel.', 'Construisez une pile de cubes.'), { ghosts: [cube({ loc: [0, 0, 2] }), cube({ loc: [0, 0, 4] })] }, [
                    { text: T('Duplică cubul, cu 2 metri mai sus', 'Duplicate the cube, 2 metres higher', 'Würfel duplizieren, 2 Meter höher', 'Dupliquez le cube, 2 mètres plus haut'), do: ['Shift+D', 'Z', '2', 'Enter'], done: ed => ed.onGhost(0) },
                    { text: T('Încă unul deasupra', 'One more on top', 'Noch einen obendrauf', 'Encore un au-dessus'), do: ['Shift+D', 'Z', '2', 'Enter'], done: ed => ed.onGhost(1) }
                ]),
                task(T('Unește cele două obiecte într-unul singur.', 'Join the two objects into one.', 'Verbinde die zwei Objekte zu einem.', 'Fusionnez les deux objets en un seul.'), { objects: [cube(), { type: 'cone', loc: [0, 0, 2] }], selected: [] }, [
                    { text: T('Selectează-le pe amândouă', 'Select both', 'Beide auswählen', 'Sélectionnez les deux'), do: ['A'], done: ed => ed.selected.size === 2 },
                    { text: T('Unește-le', 'Join them', 'Verbinden', 'Fusionnez-les'), do: ['Ctrl+J'], done: ed => ed.did('join') && ed.objects.length === 1 }
                ]),
                task(T('Proiect: termină masa.', 'Project: finish the table.', 'Projekt: Baue den Tisch fertig.', 'Projet : terminez la table.'), {
                    objects: [cube({ name: 'Top', loc: [0, 0, 2], scale: [2, 1.4, 0.12], color: '#8b5e3c' }), cube({ name: 'Leg', loc: [1.7, -1.1, 0.9], scale: [0.15, 0.15, 1], color: '#8b5e3c' })],
                    ghosts: [[-1.7, -1.1, 0.9], [1.7, 1.1, 0.9], [-1.7, 1.1, 0.9]].map(loc => cube({ loc, scale: [0.15, 0.15, 1] }))
                }, [
                    { text: T('Duplică piciorul spre stânga, pe X', 'Duplicate the leg to the left, along X', 'Bein nach links duplizieren, entlang X', 'Dupliquez le pied vers la gauche, sur X'), do: ['Shift+D', 'X', '-', '3', '.', '4', 'Enter'], done: ed => ed.onGhost(0, 0.2) },
                    { text: T('Duplică picioarele spre spate, pe Y', 'Duplicate the legs to the back, along Y', 'Beine nach hinten duplizieren, entlang Y', 'Dupliquez les pieds vers l’arrière, sur Y'), do: [{ pick: [1.7, -1.25, 0.6], extend: true }, 'Shift+D', 'Y', '2', '.', '2', 'Enter'], done: ed => ed.onGhost(1, 0.2) && ed.onGhost(2, 0.2) },
                    { text: T('Selectează tot și unește masa', 'Select everything and join the table', 'Alles auswählen und verbinden', 'Sélectionnez tout et fusionnez'), do: ['A', 'Ctrl+J'], done: ed => ed.did('join') && ed.objects.length === 1 }
                ], { long: true })
            ]
        },
        m5: {
            id: 'm5_p', main: true, xp: 60, title: T('Practică 3D: Aspect & Randare', '3D Practice: Look & Render', '3D-Praxis: Aussehen & Rendern', 'Pratique 3D : Aspect & Rendu'),
            steps: [
                task(T('Privește prin obiect.', 'Look through the object.', 'Sieh durch das Objekt hindurch.', 'Regardez à travers l’objet.'), { objects: [{ type: 'torus' }, cube({ scale: [0.4, 0.4, 0.4] })] }, [
                    { text: T('Treci pe Wireframe', 'Switch to Wireframe', 'Auf Wireframe umschalten', 'Passez en Wireframe'), do: ['Z', { menu: 'Wireframe' }], done: ed => ed.shading === 'WIREFRAME' },
                    { text: T('Înapoi la Solid', 'Back to Solid', 'Zurück zu Solid', 'Revenez en Solid'), do: ['Z', { menu: 'Solid' }], done: ed => ed.shading === 'SOLID' },
                    { text: T('Pornește X-Ray', 'Turn on X-Ray', 'X-Ray einschalten', 'Activez X-Ray'), do: ['Alt+Z'], done: ed => ed.xray }
                ]),
                task(T('Dă culoare obiectului.', 'Give the object a colour.', 'Gib dem Objekt eine Farbe.', 'Donnez une couleur à l’objet.'), { objects: [{ type: 'sphere', smooth: true, subsurf: 1 }] }, [
                    { text: T('Deschide panoul lateral', 'Open the sidebar', 'Seitenleiste öffnen', 'Ouvrez le panneau latéral'), do: ['N'], done: ed => ed.showPanel },
                    { text: T('Alege o culoare', 'Pick a colour', 'Farbe wählen', 'Choisissez une couleur'), do: [{ color: '#ea7600' }], done: ed => ed.did('color') },
                    { text: T('Arată culorile cu Material Preview', 'Show colours with Material Preview', 'Farben mit Material Preview anzeigen', 'Affichez les couleurs avec Material Preview'), do: ['Z', { menu: 'Material Preview' }], done: ed => ['MATERIAL', 'RENDERED'].includes(ed.shading) }
                ]),
                task(T('Fotografiază scena.', 'Take a picture of the scene.', 'Mache ein Bild der Szene.', 'Prenez la scène en photo.'), { objects: [cube({ color: '#3b82f6' }), { type: 'sphere', loc: [2.2, -1, -0.3], scale: [0.7, 0.7, 0.7], smooth: true, subsurf: 1, color: '#ffc800' }] }, [
                    { text: T('Privește prin cameră', 'Look through the camera', 'Durch die Kamera sehen', 'Regardez par la caméra'), do: ['Numpad 0'], done: ed => ed.did('view', e => e.from === 'camera') },
                    { text: T('Randează imaginea', 'Render the image', 'Bild rendern', 'Lancez le rendu'), do: ['F12'], done: ed => ed.did('render') }
                ])
            ]
        },
        m6: {
            id: 'm6_p', main: true, xp: 60, title: T('Practică 3D: Subdivision', '3D Practice: Subdivision', '3D-Praxis: Subdivision', 'Pratique 3D : Subdivision'),
            steps: [
                task(T('Rotunjește cubul fără să-l modelezi.', 'Round the cube without modeling it.', 'Runde den Würfel ab, ohne ihn zu modellieren.', 'Arrondissez le cube sans le modéliser.'), {}, [
                    { text: T('Adaugă Subdivision Surface, nivelul 2', 'Add Subdivision Surface, level 2', 'Subdivision Surface Stufe 2 hinzufügen', 'Ajoutez Subdivision Surface, niveau 2'), do: ['Ctrl+2'], done: ed => ed.objects.some(o => o.subsurf === 2) },
                    { text: T('Netezește-l cu Shade Smooth', 'Make it smooth with Shade Smooth', 'Mit Shade Smooth glätten', 'Lissez-le avec Shade Smooth'), do: ['RMB', { menu: 'Shade Smooth' }], done: ed => ed.objects.some(o => o.smooth) }
                ]),
                task(T('Fă o muchie ascuțită cu o tăietură de susținere.', 'Sharpen an edge with a holding cut.', 'Schärfe eine Kante mit einem Stützschnitt.', 'Rendez une arête nette avec une coupe de maintien.'), { objects: [cube({ subsurf: 2, smooth: true })] }, [
                    { text: T('Intră în Edit Mode', 'Enter Edit Mode', 'In den Edit Mode wechseln', 'Passez en Edit Mode'), do: ['Tab'], done: ed => ed.mode === 'EDIT' },
                    { text: T('Loop Cut împins aproape de margine', 'Loop Cut, slid close to the border', 'Loop Cut, nah an den Rand geschoben', 'Loop Cut, glissé près du bord'), do: ['Ctrl+R', { pick: [1, -1, 0] }, '0', '.', '8', 'Enter'], done: ed => ed.did('loopCut', e => Math.abs(e.value) > 0.5) }
                ]),
                task(T('Proiect: fă un pahar.', 'Project: make a cup.', 'Projekt: Baue einen Becher.', 'Projet : fabriquez un gobelet.'), { objects: [{ type: 'cylinder', sel: [] }], mode: 'EDIT', select: 'FACE' }, [
                    { text: T('Selectează fața de sus', 'Select the top face', 'Obere Fläche auswählen', 'Sélectionnez la face du dessus'), do: [{ pick: UP }], done: ed => facing(ed, UP) },
                    { text: T('Inset pentru grosimea peretelui', 'Inset for the wall thickness', 'Inset für die Wandstärke', 'Inset pour l’épaisseur de la paroi'), do: ['I', '0', '.', '1', '5', 'Enter'], done: ed => ed.did('inset', e => e.value > 0.04) },
                    { text: T('Extrudează în jos, în interior', 'Extrude down, inside', 'Nach unten ins Innere extrudieren', 'Extrudez vers le bas, à l’intérieur'), do: ['E', '-', '1', '.', '6', 'Enter'], done: ed => ed.did('extrude', e => e.value < -0.8 && e.value > -2) },
                    { text: T('Rotunjește-l cu Subdivision, nivelul 2', 'Round it with Subdivision, level 2', 'Mit Subdivision Stufe 2 abrunden', 'Arrondissez avec Subdivision, niveau 2'), do: ['Ctrl+2'], done: ed => ed.active?.subsurf === 2 }
                ], { long: true })
            ]
        }
    };
})();
