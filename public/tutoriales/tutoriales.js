const links = Array.from(document.querySelectorAll('#playlist a'))
const title = document.querySelector('#title')
const video = document.querySelector('video')
const error = document.querySelector('#error')
const next = document.querySelector('#next')
const statusText = document.querySelector('#status')
const transcript = document.querySelector('#transcript')

function focusPlayer() {
  title.focus({ preventScroll: true })
  title.scrollIntoView({ block: 'start' })
}

function createTranscript(track) {
  // El navegador ya conoce el texto y las marcas de tiempo del archivo WebVTT.
  const cues = Array.from(track.cues || [])
  if (!cues.length) {
    statusText.textContent = 'No hay texto disponible para este video.'
    return
  }
  statusText.textContent = 'Pulsa una marca de tiempo para ir a ese momento del video.'
  // Agrupa las líneas de subtítulos que forman una misma frase.
  const sentences = []
  for (const cue of cues) {
    const previous = sentences.at(-1)
    const text = cue.getCueAsHTML().textContent.trim()
    if (previous && !/[.!?]$/.test(previous.text)) previous.text += ' ' + text
    else sentences.push({ startTime: cue.startTime, text })
  }
  for (const cue of sentences) {
    const row = document.createElement('li')
    const time = document.createElement('button')
    const minutes = Math.floor(cue.startTime / 60)
    const seconds = Math.floor(cue.startTime % 60)
    time.textContent = minutes + ':' + String(seconds).padStart(2, '0')
    time.setAttribute('aria-label', 'Ir al momento ' + time.textContent)
    time.addEventListener('click', () => {
      video.currentTime = cue.startTime
      video.focus()
    })
    const line = document.createElement('span')
    line.textContent = cue.text
    row.append(time, line)
    transcript.append(row)
  }
}

function selectChapter() {
  const index = Math.max(
    0,
    links.findIndex((link) => link.hash === location.hash)
  )
  const current = links[index]
  const file = current.dataset.file
  const showCaptions = video.textTracks[0]?.mode === 'showing'
  video.pause()
  error.hidden = true
  for (const link of links) link.removeAttribute('aria-current')
  current.setAttribute('aria-current', 'step')
  title.textContent = current.querySelector('strong').textContent
  document.title = title.textContent + ' · Tutoriales de Ritma'
  document.querySelector('#position').textContent = 'Tutorial ' + (index + 1) + ' de ' + links.length
  document.querySelector('#download').href = file + '.mp4'
  document.querySelector('#captions').href = file + '.vtt'
  document.querySelector('#widgets').hidden = !current.hasAttribute('data-widgets')
  next.hidden = index === links.length - 1
  if (!next.hidden) {
    next.href = links[index + 1].hash
    next.setAttribute(
      'aria-label',
      'Siguiente tutorial, ' + links[index + 1].querySelector('strong').textContent
    )
  }

  transcript.replaceChildren()
  statusText.textContent = 'Cargando la transcripción…'
  const captions = document.createElement('track')
  captions.kind = 'captions'
  captions.srclang = 'es'
  captions.label = 'Español'
  captions.src = file + '.vtt'
  captions.addEventListener('load', () => {
    if (captions.isConnected) createTranscript(captions.track)
  })
  captions.addEventListener('error', () => {
    if (captions.isConnected)
      statusText.textContent = 'No se pudo cargar el texto. Puedes descargar los subtítulos.'
  })
  video.replaceChildren(captions)
  video.poster = file + '.webp'
  video.src = file + '.mp4'
  captions.track.mode = showCaptions ? 'showing' : 'hidden'
}

video.addEventListener('error', () => {
  error.hidden = false
})
for (const link of links) {
  link.addEventListener('click', () => {
    if (link.hash === location.hash) focusPlayer()
  })
}
window.addEventListener('hashchange', () => {
  selectChapter()
  focusPlayer()
})
selectChapter()
