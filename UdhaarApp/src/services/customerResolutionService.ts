import type {Customer} from '../types/models';
import {addCustomer, getAllCustomers} from './customerService';
import {clarifyDuplicate} from './llmService';
import {transcribeAudio} from './sttService';
import {speak, speakStream} from './ttsService';

const normalizeName = (value: string): string =>
  value
    .trim()
    .toLocaleLowerCase('hi-IN')
    .replace(/[\s._'-]+/g, '');

const levenshteinDistance = (left: string, right: string): number => {
  const previous = Array.from({length: right.length + 1}, (_, index) => index);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost =
        left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost,
      );
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[right.length];
};

export const findCustomerMatches = (
  name: string,
  customers: Customer[],
): Customer[] => {
  const normalizedQuery = normalizeName(name);
  if (!normalizedQuery) {
    return [];
  }

  const exactMatches = customers.filter(
    customer => normalizeName(customer.name) === normalizedQuery,
  );
  if (exactMatches.length > 0) {
    return exactMatches;
  }

  const rankedMatches = customers
    .map(customer => ({
      customer,
      distance: levenshteinDistance(
        normalizedQuery,
        normalizeName(customer.name),
      ),
    }))
    .filter(({customer, distance}) => {
      const candidateLength = normalizeName(customer.name).length;
      const maxLength = Math.max(normalizedQuery.length, candidateLength);
      return distance <= Math.max(1, Math.floor(maxLength * 0.3));
    })
    .sort((left, right) => left.distance - right.distance);

  if (rankedMatches.length === 0) {
    return [];
  }

  const closestDistance = rankedMatches[0].distance;
  return rankedMatches
    .filter(match => match.distance === closestDistance)
    .map(match => match.customer);
};

const ordinalTerms = [
  ['pehla', 'pahla', 'पहला', 'पहली', 'first', 'one', 'ek', 'एक'],
  ['doosra', 'dusra', 'दूसरा', 'दूसरी', 'second', 'two', 'do', 'दो'],
  ['teesra', 'tisra', 'तीसरा', 'तीसरी', 'third', 'three', 'teen', 'तीन'],
  ['chautha', 'चौथा', 'चौथी', 'fourth', 'four', 'chaar', 'चार'],
  ['paanchva', 'पांचवां', 'पांचवीं', 'fifth', 'five', 'paanch', 'पांच'],
  ['chhatha', 'छठा', 'छठी', 'sixth', 'six', 'chhah', 'छह'],
  ['saatva', 'सातवां', 'सातवीं', 'seventh', 'seven', 'saat', 'सात'],
  ['aathva', 'आठवां', 'आठवीं', 'eighth', 'eight', 'aath', 'आठ'],
  ['nauva', 'नौवां', 'नौवीं', 'ninth', 'nine', 'nau', 'नौ'],
  ['dasva', 'दसवां', 'दसवीं', 'tenth', 'ten', 'das', 'दस'],
];

const normalizeSpokenDigits = (value: string): string =>
  value.replace(/[०-९]/g, digit => String('०१२३४५६७८९'.indexOf(digit)));

const selectFromAnswer = (
  answer: string,
  matches: Customer[],
): Customer | null => {
  const normalizedAnswer = normalizeSpokenDigits(
    answer.toLocaleLowerCase('hi-IN'),
  );
  const answerDigits = normalizedAnswer.replace(/\D/g, '');

  const phoneMatches = matches.filter(customer => {
    const suffix = customer.phone?.replace(/\D/g, '').slice(-4);
    return Boolean(suffix && answerDigits.includes(suffix));
  });
  if (phoneMatches.length === 1) {
    return phoneMatches[0];
  }

  const explicitOption = normalizedAnswer.match(
    /(?:option|ऑप्शन|vikalp|विकल्प|number|नंबर)\s*(?:number|नंबर)?\s*(\d{1,2})/,
  );
  if (explicitOption) {
    const optionIndex = Number(explicitOption[1]) - 1;
    return matches[optionIndex] ?? null;
  }

  const spokenTerms = normalizedAnswer.split(/[\s,.;!?।]+/).filter(Boolean);
  const ordinalMatches = ordinalTerms
    .map((terms, index) =>
      terms.some(term => spokenTerms.includes(term)) ? index : -1,
    )
    .filter(index => index >= 0 && index < matches.length);
  if (ordinalMatches.length === 1) {
    return matches[ordinalMatches[0]];
  }

  const nameMatches = matches.filter(customer =>
    normalizeName(normalizedAnswer).includes(normalizeName(customer.name)),
  );
  return nameMatches.length === 1 ? nameMatches[0] : null;
};

const clarifyCustomer = async (
  name: string,
  matches: Customer[],
): Promise<Customer> => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await speak('Jawab clear nahi hua. Kripya option number boliye.');
    }

    await speakStream(clarifyDuplicate(name, matches));
    const answer = await transcribeAudio();
    const selectedCustomer = selectFromAnswer(answer, matches);
    if (selectedCustomer) {
      return selectedCustomer;
    }
  }

  throw new Error('Customer selection clear nahi hui, dobara try karein');
};

export const resolveCustomer = async (name: string): Promise<Customer> => {
  const customers = await getAllCustomers();
  const matches = findCustomerMatches(name, customers);

  if (matches.length === 0) {
    return addCustomer(name);
  }
  if (matches.length === 1) {
    return matches[0];
  }

  return clarifyCustomer(name, matches);
};
