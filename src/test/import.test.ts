import { describe, it, expect } from 'vitest'
import { programFromText, programFromRows, menuFromText, menuFromRows, parseCSV, parseRest, toCSV } from '../lib/importParse'

describe('program import', () => {
  it('parses coach text and keeps names exactly', () => {
    const txt = `Day 1 - Legs\nLeg Press 4x10-12 rest 2 min\n- push through heels\nRomanian Deadlift - 3 sets x 8 reps RIR 1\nREST\nDay 2: Back\n1. Chest Supported T-Bar Row 3 x 8-10\nrandom unparseable sentence about life`
    const { program, unparsed } = programFromText(txt, 'Coach')
    expect(program.days.map((d) => d.name)).toEqual(['Day 1 - Legs', 'REST', 'Day 2: Back'])
    const legs = program.days[0].exercises
    expect(legs[0].name).toBe('Leg Press')
    expect(legs[0].sets).toHaveLength(4)
    expect(legs[0].sets[0].reps).toBe('10-12')
    expect(legs[0].restSec).toBe(120)
    expect(legs[0].coachNotes).toContain('push through heels')
    expect(legs[1].name).toBe('Romanian Deadlift')
    expect(legs[1].rir).toBe('1')
    expect(program.days[1].isRest).toBe(true)
    expect(program.days[2].exercises[0].name).toBe('Chest Supported T-Bar Row')
    expect(unparsed).toContain('random unparseable sentence about life')
    expect(program.importHash).toBeTruthy()
  })
  it('parses spreadsheet rows with headers', () => {
    const rows = parseCSV('Day,Exercise,Sets,Reps,Rest,Notes\nPush,Incline DB Press,3,8-10,90s,"slow, controlled"\nPush,Cable Fly,2,12-15,60,\nPull,Lat Pulldown,3,10,2:00,')
    const { program } = programFromRows(rows, 'x')
    expect(program.days).toHaveLength(2)
    expect(program.days[0].exercises[0]).toMatchObject({ name: 'Incline DB Press', restSec: 90, coachNotes: 'slow, controlled' })
    expect(program.days[1].exercises[0].restSec).toBe(120)
  })
  it('same content → same hash (duplicate detection)', () => {
    expect(programFromText('Day 1\nSquat 3x5', 'a').program.importHash).toBe(programFromText('Day 1\nSquat 3x5', 'b').program.importHash)
  })
  it('rest parsing', () => { expect(parseRest('1:30')).toBe(90); expect(parseRest('2 min')).toBe(120); expect(parseRest('75s')).toBe(75) })
})

describe('menu import', () => {
  it('text: grams kept, macros never guessed', () => {
    const { plan } = menuFromText('Meal 1\n200g chicken breast\nRice (dry) 80g\n2 rice cakes\nMeal 2\n- 250 gr cottage 5%', 'm')
    expect(plan.meals).toHaveLength(2)
    expect(plan.meals[0].items[0]).toMatchObject({ name: 'chicken breast', grams: 200 })
    expect(plan.meals[0].items[1]).toMatchObject({ name: 'Rice (dry)', grams: 80 })
    expect(plan.meals[0].items[2]).toMatchObject({ name: 'rice cakes', servings: 2 })
    expect(plan.meals[0].items[0].kcal).toBeUndefined()
    expect(plan.meals[1].items[0]).toMatchObject({ name: 'cottage 5%', grams: 250 })
  })
  it('rows with nutrition columns', () => {
    const { plan } = menuFromRows(parseCSV('Meal,Food,Grams,Kcal,Protein,Carbs,Fat\nBreakfast,Oats,80,300,10,54,6\nBreakfast,Whey,30,120,24,,'), 'm')
    expect(plan.meals[0].items[1]).toMatchObject({ name: 'Whey', grams: 30, kcal: 120, protein: 24 })
    expect(plan.meals[0].items[1].carbs).toBeUndefined()
  })
  it('CSV round trip with quotes', () => {
    expect(parseCSV(toCSV([['a', 'b,c', 'd"e']]))).toEqual([['a', 'b,c', 'd"e']])
  })
})
