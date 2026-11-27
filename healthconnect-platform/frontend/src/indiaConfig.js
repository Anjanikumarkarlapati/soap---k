export const INDIA_CONTACT = {
  organization: 'HealthConnect Solutions India Pvt. Ltd.',
  regionLabel: 'India Telemedicine Network · IST (Asia/Kolkata)',
  addressLine1: 'Level 8, Prestige Meridian Tower, 29 MG Road',
  addressLine2: 'Bengaluru, Karnataka 560001, India',
  phone: '+91 80 4129 6400',
  tollFree: '1800 102 4428',
  email: 'care.india@healthconnect.in',
  hours: 'Mon–Sat, 7:00 AM – 10:00 PM IST · 24×7 Clinical Support Desk',
  emergencyNotice: 'Not for medical emergencies. For urgent care in India, call 112 or 108 immediately.',
};

export const CLINIC_IMAGES = {
  hero: '/src/assets/images/india_telehealth_hero_1795803740370.jpg',
};

export const PRACTITIONER_PORTRAITS = {
  'prc-meera': '/src/assets/images/doctor_meera_iyer_1795803742552.jpg',
  'Dr. Meera Iyer': '/src/assets/images/doctor_meera_iyer_1795803742552.jpg',
  'prc-arvind': '/src/assets/images/doctor_arvind_menon_1795806486334.jpg',
  'Dr. Arvind Menon': '/src/assets/images/doctor_arvind_menon_1795806486334.jpg',
  'prc-ananya-sharma': '/src/assets/images/doctor_ananya_sharma_1795806486784.jpg',
  'Dr. Ananya Sharma': '/src/assets/images/doctor_ananya_sharma_1795806486784.jpg',
  'prc-rohan-deshmukh': '/src/assets/images/doctor_rohan_deshmukh_1795806487893.jpg',
  'Dr. Rohan Deshmukh': '/src/assets/images/doctor_rohan_deshmukh_1795806487893.jpg',
  'prc-priya-nair': '/src/assets/images/doctor_priya_nair_1795806488676.jpg',
  'Dr. Priya Nair': '/src/assets/images/doctor_priya_nair_1795806488676.jpg',
  'prc-james': '/src/assets/images/doctor_james_okafor_1795803744527.jpg',
  'Dr. James Okafor': '/src/assets/images/doctor_james_okafor_1795803744527.jpg',
  'prc-sofia': '/src/assets/images/doctor_sofia_lindqvist_1795803743158.jpg',
  'Dr. Sofia Lindqvist': '/src/assets/images/doctor_sofia_lindqvist_1795803743158.jpg',
};

export function resolvePortrait(id, name) {
  if (id && PRACTITIONER_PORTRAITS[id]) return PRACTITIONER_PORTRAITS[id];
  if (name && PRACTITIONER_PORTRAITS[name]) return PRACTITIONER_PORTRAITS[name];
  return null;
}
