from pathlib import Path
import json
from PIL import Image
public = Path('public')
ccby = ('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
ccsa = ('CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/')
cc0 = ('CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/')
dvids = ('Domínio público nos EUA · DVIDS', 'https://www.dvidshub.net/about/copyright')
stick_base = 'https://hammaadworks.github.io/stickfit/'
open_base = 'https://github.com/hitmanrepo/open-exercise-illustrations'
docs = []

def register(id, name, english, primary, secondary, equipment, iso, source, url, terms, credit, notes, background=None):
    f = public / 'assets/exercises' / (id + '.gif')
    present = f.is_file()
    license, license_url = terms
    record = dict(id=id, name=name, nameEn=english, image=f'/assets/exercises/{id}.gif' if present else None,
                  source=source, sourceUrl=url, license=license, attribution=credit, primaryMuscles=primary,
                  secondaryMuscles=secondary, equipment=equipment, isIsometric=iso, validated=present,
                  licenseUrl=license_url, notes=notes)
    if present:
        with Image.open(f) as im:
            record.update(width=im.width, height=im.height, bytes=f.stat().st_size, frames=im.n_frames,
                          background=background)
    docs.append(record)

def stick(id, name, english, primary, secondary, equipment, notes, original=None, iso=False):
    register(id, name, english, primary, secondary, equipment, iso, 'stickfit',
             stick_base + 'play.html?move=' + (original or id), ccby,
             'Animação stickfit por Hammaad (CC BY 4.0). GIF original.', notes, 'dark')

register('reverse-lunge', 'Afundo reverso', 'Bodyweight Reverse Lunge',
         ['Quadríceps', 'Glúteo máximo'], ['Isquiotibiais', 'Adutores', 'Abdominais'], [], False,
         'DVIDS', 'https://www.dvidshub.net/video/551833/stationary-reverse-lunge', dvids,
         'Capt. Matthew Holfinger, U.S. Marine Corps, via DVIDS. Trecho convertido para GIF sem áudio e redimensionado. The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.',
         'Filmagem de uma repetição sem carga, com passo para trás e retorno à posição inicial.', 'light')
register('bulgarian-split-squat', 'Agachamento búlgaro', 'Bodyweight Bulgarian Split Squat',
         ['Quadríceps', 'Glúteo máximo'], ['Adutores', 'Isquiotibiais', 'Abdominais'], ['Banco ou caixa'], False,
         'Exercise Animatic', 'https://www.exerciseanimatic.com/product-page/bulgarian-split-squat-left-bodyweight-side-view',
         ('Licença comercial mediante aquisição', 'https://www.exerciseanimatic.com/license'), '',
         'Alternativa 3D sem carga, com vista lateral e músculos destacados. Para incluir o arquivo, é preciso adquirir uma licença que cubra a distribuição pretendida.')
register('bodyweight-squat', 'Agachamento livre', 'Bodyweight Squat',
         ['Quadríceps', 'Glúteo máximo'], ['Adutor magno', 'Isquiotibiais', 'Eretores da espinha'], [], False,
         'Wikimedia Commons', 'https://commons.wikimedia.org/wiki/File:Bodyweight_Squats.gif', ccsa,
         '“Bodyweight Squats.gif”, Danielflefil, via Wikimedia Commons. GIF redimensionado, com menos quadros e cores. Derivado sob CC BY-SA 4.0.',
         'Filmagem lateral de uma repetição completa sem carga.', 'light')
stick('pull-up', 'Barra fixa', 'Pull-up', ['Latíssimo do dorso'], ['Bíceps braquial', 'Braquial', 'Trapézio inferior'],
      ['Barra fixa'], 'Ilustração esquemática da subida e descida na barra.')
stick('hollow-body-hold', 'Canoinha', 'Hollow Body Hold', ['Reto abdominal', 'Oblíquos'],
      ['Flexores do quadril', 'Transverso do abdome'], [], 'Posição isométrica com pernas estendidas e braços junto às orelhas.',
      'hollow-hold', iso=True)
stick('standing-calf-raise', 'Elevação de panturrilha em pé', 'Standing Calf Raise', ['Gastrocnêmio', 'Sóleo'],
      ['Estabilizadores do tornozelo'], ['Cadeira para equilíbrio'],
      'Elevação com os dois pés, em solo plano, com apoio leve em cadeira para equilíbrio.', 'chair-heel-raise')
register('prone-w-raise', 'Elevação dos braços em W de bruços', 'Prone W Raise',
         ['Trapézio médio e inferior', 'Romboides', 'Deltoide posterior'], ['Infraespinal', 'Redondo menor'], [], False,
         'U.S. Army Holistic Health and Fitness', 'https://www.youtube.com/watch?v=t4k4KfQYK84',
         ('Permissão de download e redistribuição do vídeo não confirmada', None), '',
         'Vídeo oficial para avaliação da técnica. A entrega de um GIF depende de um original com download autorizado ou de uma gravação própria.')
stick('push-up', 'Flexão no chão', 'Push-up', ['Peitoral maior', 'Tríceps braquial'],
      ['Deltoide anterior', 'Serrátil anterior', 'Abdominais'], [], 'Ilustração esquemática da flexão com mãos e pés no chão.')
register('parallel-bar-dips', 'Paralelas', 'Parallel Bar Dips', ['Tríceps braquial', 'Peitoral maior'],
         ['Deltoide anterior'], ['Barras paralelas'], False, 'SportsReflector',
         'https://sportsreflector.com/animations/bw-dip', ccby,
         '“Dip” 3D Exercise Animation by SportsReflector. © 2026 SportsReflector Research (CC BY 4.0). Uma repetição convertida para GIF e redimensionada.',
         'Animação anatômica 3D com músculos destacados e crédito original no rodapé.', 'dark')
stick('glute-bridge', 'Ponte de glúteos', 'Glute Bridge', ['Glúteo máximo'], ['Isquiotibiais', 'Abdominais'],
      [], 'Ilustração esquemática da subida e descida do quadril com os pés no chão.')
stick('forearm-plank', 'Prancha frontal', 'Forearm Plank', ['Reto abdominal', 'Transverso do abdome', 'Oblíquos'],
      ['Glúteos', 'Quadríceps', 'Serrátil anterior'], [], 'Posição isométrica com apoio nos antebraços e mãos fechadas.',
      'fist-plank', iso=True)
register('side-plank', 'Prancha lateral', 'Side Plank', ['Oblíquos', 'Quadrado lombar'],
         ['Glúteo médio', 'Serrátil anterior'], [], True, 'Open Exercise Illustrations',
         open_base + '/blob/main/images/side-plank/hold.webp', cc0,
         'Open Exercise Illustrations, CC0 1.0. Posição original convertida para GIF e redimensionada.',
         'Ilustração 3D estática com um antebraço no chão e pernas estendidas.', 'dark')
register('inverted-row', 'Remada invertida', 'Inverted Row', ['Latíssimo do dorso', 'Romboides', 'Trapézio médio'],
         ['Bíceps braquial', 'Deltoide posterior', 'Abdominais'], ['Barra baixa fixa'], False,
         'Workout Guide', 'https://bryllim.github.io/workout-guide/exercises/inverted-row/', ccsa,
         'Ilustrações de Bryl Lim (Workout Guide), com o primeiro quadro derivado de Everkinetic. Rasterização, troca de cores e montagem do ciclo sob CC BY-SA 4.0.',
         'Sequência de três poses distintas: braços estendidos, posição intermediária e peito junto à barra, com retorno em ordem inversa.', 'light')

data = json.dumps(docs, ensure_ascii=False, indent=2) + '\n'
(public/'exercises.json').write_text(data, encoding='utf-8', newline='\n')
preview = public/'exercises-preview.html'
html = preview.read_text(encoding='utf-8')
start = '<script id="exercise-data" type="application/json">\n'
before, rest = html.split(start, 1)
after = rest.split('</script>', 1)[1]
preview.write_text(before + start + data.replace('<','\\u003c') + '</script>' + after, encoding='utf-8', newline='\n')
for r in docs:
 print(r['id'],r.get('bytes'),r.get('width'),r.get('height'),r.get('frames'))
print('Total bytes:',sum(r.get('bytes',0) for r in docs))
