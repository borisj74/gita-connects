/** One word that can be followed through the Gita. */
export interface KeyWord {
  word: string;
  /** In the app's own words. Never taken from a translation or a commentary. */
  meaning: string;
  /**
   * Every form that counts, split by spaces. ch is written c and chh is ch, as scholars write them; a ’ at the
   * front is an a that the word before took away.
   */
  forms: string;
  /** Verses in which a form is another word, or has another meaning. */
  except?: Readonly<Record<string, readonly string[]>>;
}

/**
 * The key words, each with the exact forms it has in the transliteration in src/data/verses. Every form in the text
 * was listed and sorted by hand. In: the noun in all its cases, compounds that keep its meaning, and words for
 * someone or something that has it, such as yogī. Out: opposites, verbs (but for mokṣa) and words that only look alike.
 */
export const KEY_WORDS: readonly KeyWord[] = [
  {
    word: 'abhyāsa',
    meaning: 'practice, doing something again and again',
    forms: 'abhyāsa abhyāsād abhyāsāj abhyāse abhyāsena pūrvābhyāsena',
  },
  {
    word: 'adharma',
    meaning: 'what goes against dharma',
    forms: 'adharmābhibhavāt adharmaṁ adharmasya adharmo',
  },
  {
    word: 'ahaṅkāra',
    meaning: 'the sense of “I”, ego',
    forms: 'ahankāra ahankāraṁ ahankārān ahankāro dambhāhankāra sāhankāreṇa',
  },
  {
    word: 'ajñāna',
    meaning: 'not knowing, ignorance',
    forms: 'ajñāna ajñānaṁ ajñānenāvṛtaṁ ’jñānaṁ',
  },
  {
    word: 'ātmā',
    meaning: 'the self, the soul',
    forms: `
      adhyātma adhyātmaṁ akṛtātmāno anātmanas asaṅyatātmanā ātma ātmā ātmaiva ātmanā ātmanaḥ ātmānaṁ ātmānas
      ātmanātmānaṁ ātmani ātmany ātmanyeva ātmanyevāvatiṣṭhate ātmātmanas ātmaupamyena ātmavān ātmavantaṁ
      bhūtātma bhūtātmā caivātmanātmānaṁ cātmani cittātmā darśayātmānaṁ dharmātmā dhṛtyātmānaṁ dhyānenātmani
      ’dhyātmaṁ drakṣyasyātmanyatho evātmanā evātmanātmānaṁ grāheṇātmano hyātma hyātmano jitātmā jitātmanaḥ
      jñānāsinātmanaḥ kālenātmani kāmātmānaḥ mahātmā mahātman mahātmanaḥ mahātmānaḥ mahātmānas mamātmā
      mūrdhnyādhāyātmanaḥ nāśayāmyātma naṣṭātmāno nātmānaṁ nindātma niyatātmabhiḥ pacantyātma paramātmā
      paramātmāyaṁ paramātmeti paramātmety prasannātmā praśāntātmā prayatātmanaḥ sadātmānaṁ sambhavāmyātma
      sannavyayātmā sannyasyādhyātma sanśayātmā sanśayātmanaḥ sanstabhyātmānaṁ sparśeṣvasaktātmā tadātmānaṁ
      tathātmā tathātmānaṁ tṛptātmā tvātma tvātmaiva tyaktvātma vartetātmaiva vaśyātmanā vidheyātmā
      viditātmanāṁ vijitātmā vimūḍhātmā vindatyātmani vistareṇātmano viśuddhātmā yatātmā yatātmānaḥ yatātmavān
      yenātmaivātmanā yuktātmā`,
  },
  {
    word: 'avyakta',
    meaning: 'not shown, beyond the senses',
    forms: 'avyakta avyaktā avyaktād avyaktādīni avyaktaṁ avyaktāsakta avyakto tatraivāvyakta ’vyaktāt ’vyakto',
  },
  {
    word: 'bhakti',
    meaning: 'love and devotion',
    forms: 'bhakta bhaktā bhaktaḥ bhaktās bhakteṣv bhakti bhaktiṁ bhaktimān bhaktir bhakto bhaktyā bhaktyupahṛtaṁ',
  },
  {
    word: 'bhaya',
    meaning: 'fear',
    forms: 'bhaya bhayābhaye bhayād bhayaṁ bhayānakāni bhayāt bhayāvahaḥ bhayena bhayodvegair cābhayameva',
  },
  {
    word: 'bhūta',
    meaning: 'a being, or an element of nature',
    forms: `
      adhibhūtaṁ bhūta bhūtādiṁ bhūtaṁ bhūtānāṁ bhūtāni bhūtāny bhūtānyaśeṣeṇa bhūtāśaya bhūtātma bhūtātmā
      bhūtejyā bhūteśa bhūteṣu bhūteṣv sādhibhūtādhidaivaṁ`,
    except: { 'bhūtaṁ': ['6.27'], 'bhūto': ['5.24'], 'bhūtaḥ': ['15.7', '18.54'], 'bhūtāṁ': ['7.5'] },
  },
  {
    word: 'brahma',
    meaning: 'the Absolute, the greatest reality',
    forms: `
      brahma brahmāgnau brahmāgnāvapare brahmaiva brahmākṣara brahmaṇā brahmaṇaḥ brahmaṇas brahmaṇi brahmaṇo
      brahmaṇyādhāya brahmārpaṇaṁ brahmātivartate brāhmī brahmodbhavaṁ`,
    except: { 'brahmaṇo': ['8.17', '11.37'], 'brahma': ['8.16', '18.42'] },
  },
  {
    word: 'buddhi',
    meaning: 'the understanding that decides',
    forms: `
      buddhau buddhayaḥ buddhayas buddhayo buddheḥ buddher buddhi buddhiḥ buddhiṁ buddhimān buddhimatāṁ
      buddhir buddhis buddhitvān buddhyā durbuddher`,
  },
  {
    word: 'deha',
    meaning: 'the body',
    forms: 'deha dehā dehaṁ dehāntara dehavadbhir dehe deheṣu dehī dehikaṁ dehinaḥ dehinaṁ dehināṁ dehino',
  },
  {
    word: 'dharma',
    meaning: 'what is right, and one’s own duty',
    forms: `
      dharma dharmāḥ dharmaṁ dharmān dharmāṇāṁ dharmāś dharmasya dharmasyāsya dharmāt dharmātmā dharmāviruddho
      dharme dharmo dharmyāddhi dharmyaṁ dharmyāmṛtaṁ`,
  },
  {
    word: 'dhyāna',
    meaning: 'meditation',
    forms: 'dhyāna dhyānaṁ dhyānāt dhyānenātmani',
  },
  {
    word: 'duḥkha',
    meaning: 'pain, unhappiness',
    forms: 'duḥkha duḥkhair duḥkhālayaṁ duḥkhaṁ duḥkhānāṁ duḥkhāntaṁ duḥkhataraṁ duḥkhe duḥkhena duḥkheṣu duḥkheṣv',
  },
  {
    word: 'guṇa',
    meaning: 'a quality; one of the three forces of nature',
    forms: `
      guṇa guṇā guṇābhāsaṁ guṇāḥ guṇaiḥ guṇair guṇān guṇānś guṇānvitaṁ guṇatas guṇātītaḥ guṇebhyaḥ guṇebhyaś
      guṇeṣu guṇya guṇyo`,
  },
  {
    word: 'indriya',
    meaning: 'a sense, such as sight or hearing',
    forms: `
      atīndriyaṁ cendriya cittendriya indriyāgniṣu indriyair indriyaiś indriyāṇāṁ indriyāṇi
      indriyāṇīndriyārthebhyas indriyāṇīndriyārtheṣu indriyāṇyādau indriyārāmo indriyārthān indriyārtheṣu
      indriyasyendriyasyārthe indriyebhyaḥ jitendriyaḥ karmendriyaiḥ karmendriyāṇi manasaivendriya
      nendriyārtheṣu prāṇendriya sanniyamyendriya sanyatendriyaḥ sarvāṇīndriya sarvendriya ṣaṣṭhānīndriyāṇi
      śrotrādīnīndriyāṇyanye tvindriyāṇi vijitendriyaḥ viṣayendriya yasyendriyāṇi yatendriya`,
  },
  {
    word: 'jñāna',
    meaning: 'knowledge, knowing',
    forms: `
      jñāna jñānā jñānād jñānāgni jñānāgniḥ jñānāḥ jñānaṁ jñānānāṁ jñānārtha jñānāsinātmanaḥ jñānasya jñānavān
      jñānāvasthita jñānavatāṁ jñāne jñānena jñānī jñānibhyo jñāninas jñānino`,
  },
  {
    word: 'kāma',
    meaning: 'desire',
    forms: `
      kāma kāmā kāmadhuk kāmaḥ kāmāḥ kāmais kāmaṁ kāmāṁstu kāmān kāmāns kāmārthān kāmāt kāmātmānaḥ kāmebhyo
      kāmepsunā kāmī kāmo kāmopabhoga kāmyānāṁ kāmyayā`,
  },
  {
    word: 'karma',
    meaning: 'action, work, and what comes of it',
    forms: `
      karma karmā karmabhiḥ karmabhir karmaiva karmajā karmākhilaṁ karmaṇā karmaṇaḥ karmāṇaḥ karmaṇaiva
      karmaṇāṁ karmāṇaṁ karmaṇas karmaṇi karmāṇi karmaṇo karmāṇo karmānubandhīni karmaṇy karmāṇy
      karmaṇyabhipravṛtto karmaṇyatandritaḥ karmaṇyavidvānso karmasu karmasv karmendriyaiḥ karmendriyāṇi
      karmibhyaś`,
  },
  {
    word: 'krodha',
    meaning: 'anger',
    forms: 'krodha krodhā krodhād krodhaḥ krodhaṁ krodhas krodho krodhodbhavaṁ',
  },
  {
    word: 'loka',
    meaning: 'the world, a world, people',
    forms: 'loka lokā lokāḥ lokaṁ lokān lokas lokās lokasya loke loke’smin lokeṣu loko trailokya',
  },
  {
    word: 'manas',
    meaning: 'the mind',
    forms: `
      mana manā manaḥ manāḥ manaś manasā mānasā manasācalena mānasaḥ manasaivendriya manasaṁ mānasaṁ manasas
      manaso mano manobhir manorathaṁ`,
  },
  {
    word: 'māyā',
    meaning: 'Kṛṣṇa’s power that makes the world appear',
    forms: 'māyā māyāṁ māyayā māyayāpahṛta',
  },
  {
    word: 'moha',
    meaning: 'confusion, delusion',
    forms: 'moha mohā mohād mohaḥ mohaṁ mohāt mohau mohena moho sammohaḥ sammohaṁ sammohāt',
  },
  {
    word: 'mokṣa',
    meaning: 'release from birth and death',
    forms: 'mokṣa mokṣaṁ mokṣāya mokṣayiṣyāmi mokṣyase vimokṣaṇāt vimokṣāya vimokṣyase',
  },
  {
    word: 'phala',
    meaning: 'fruit, result',
    forms: 'aphala aphalākāṅkṣibhir phala phalair phalākāṅkṣī phalaṁ phalāni phalāsaṅgaṁ phale phaleṣu',
  },
  {
    word: 'prajñā',
    meaning: 'deep, steady wisdom',
    forms: 'prajñā prajñāṁ prajñas prajñasya',
  },
  {
    word: 'prakṛti',
    meaning: 'nature',
    forms: 'prakṛteḥ prakṛter prakṛti prakṛtiḥ prakṛtiṁ prakṛtir prakṛtis prakṛtyā prakṛtyaiva',
  },
  {
    word: 'prāṇa',
    meaning: 'the life breath',
    forms: 'prāṇa prāṇā prāṇaṁ prāṇāṁs prāṇān prāṇāpāna prāṇāpānau prāṇāyāma prāṇe prāṇendriya prāṇeṣu prāṇināṁ',
  },
  {
    word: 'puruṣa',
    meaning: 'a person; the one who dwells in the body',
    forms: `
      puruṣa puruṣā puruṣaḥ pūruṣaḥ puruṣaṁ puruṣarṣabha puruṣas puruṣaś puruṣasya puruṣau puruṣo puruṣottama
      puruṣottamaḥ puruṣottamaṁ`,
  },
  {
    word: 'rajas',
    meaning: 'passion, the restless guṇa',
    forms: `
      rajaḥ rajas rājasaḥ rājasāḥ rajasaṁ rājasaṁ rajasas rājasās rājasasyeṣṭā rajasi rājasī rajaso rajasy
      rajo`,
  },
  {
    word: 'śānti',
    meaning: 'peace',
    forms: 'chāntiṁ chāntir praśānta praśāntasya praśāntātmā śānta śantiṁ śāntiṁ śāntir śānto',
  },
  {
    word: 'saṅga',
    meaning: 'attachment, clinging',
    forms: 'phalāsaṅgaṁ saṅga saṅgaḥ saṅgaṁ saṅgas saṅgasya saṅgāt saṅgena saṅgināṁ saṅgiṣu saṅgo',
  },
  {
    word: 'sannyāsa',
    meaning: 'giving up, renouncing',
    forms: `
      nyāsaṁ sannyāsa sannyāsaḥ sannyāsaṁ sannyasanād sannyāsas sannyāsasya sannyāsāt sannyāsenādhigacchati
      sannyāsī sannyāsināṁ`,
  },
  {
    word: 'sattva',
    meaning: 'goodness, the clear guṇa',
    forms: `
      sattva sattvaṁ sattvānurūpā sattvāt sattvavatāṁ sattve sāttvika sāttvikā sāttvikaḥ sāttvikaṁ sāttvikī
      sāttviko`,
    except: { 'sattvaṁ': ['10.41', '13.27', '18.40'] },
  },
  {
    word: 'śraddhā',
    meaning: 'faith, trust',
    forms: `
      chraddhaḥ śraddadhānā śraddhā śraddhāṁ śraddhāvān śraddhāvanto śraddhayā śraddhayānvitāḥ śraddhayārcituṁ
      śraddhayopeto`,
  },
  {
    word: 'sukha',
    meaning: 'happiness, ease',
    forms: 'sukha sukhaḥ sukhaṁ sukhāni sukhasyaikāntikasya sukhe sukhena sukheṣu sukhī sukhinaḥ sukho',
  },
  {
    word: 'tamas',
    meaning: 'ignorance, the dull guṇa',
    forms: `
      tama tamaḥ tamas tamaś tāmasa tāmasā tamasaḥ tāmasaḥ tāmasāḥ tāmasaṁ tāmasāś tamasāvṛtā tamasi tāmasī
      tamaso tamasy tamo`,
    except: { 'tamaḥ': ['4.36'] },
  },
  {
    word: 'tapas',
    meaning: 'discipline, austerity',
    forms: 'tapa tapaḥ tapaḥsu tapas tapaś tapasā tapasāṁ tapasi tapasvibhyo tapasviṣu tapo tapobhir',
  },
  {
    word: 'tyāga',
    meaning: 'letting go',
    forms: 'parityāgas parityāgī tyāga tyāgāc tyāgaḥ tyāgaṁ tyāgas tyāgasya tyāge tyāgī tyāgīty tyāgo',
  },
  {
    word: 'yajña',
    meaning: 'sacrifice, offering',
    forms: `
      adhiyajñaḥ adhiyajño sādhiyajñaṁ yajña yajñā yajñād yajñādhyayanair yajñaḥ yajñāḥ yajñair yajñais yajñāj
      yajñaṁ yajñānāṁ yajñārthāt yajñas yajñaś yajñās yajñāś yajñāyācarataḥ yajñe yajñena yajñenaivopajuhvati
      yajñeṣu yajño`,
  },
  {
    word: 'yoga',
    meaning: 'joining with the Highest, and the path to it',
    forms: `
      yoga yogāc yogād yogāgnau yogaḥ yogair yogaṁ yogārūḍhas yogārūḍhasya yogas yogaś yogasaṅjñitaṁ
      yogasansiddhaḥ yogasya yogāt yogau yogāya yoge yogena yogenāvyabhicāriṇyā yogeśvara yogeśvaraḥ
      yogeśvarāt yogeśvaro yogī yoginaḥ yoginaṁ yogināṁ yoginaś yogino yogins yogo`,
  },
];
