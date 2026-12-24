import type { Listing } from './types';

// Chỉ dùng khi backend chưa kết nối được; dữ liệu thật luôn lấy từ GET /api/v1/listings.
export const SAMPLE_LISTINGS: Listing[] = [
  {
    id: 'sample-room-1',
    latitude: 10.868,
    longitude: 106.804,
    title: 'Studio ban công, đón nắng',
    description:
      'Căn studio sáng thoáng, có ban công riêng và đầy đủ nội thất. Khu vực yên tĩnh, thuận tiện đi làm và học tập.',
    provinceCity: 'TP. Hồ Chí Minh',
    wardCommune: 'Phường Linh Trung, TP. Thủ Đức',
    streetAddress: '12 đường số 8, Phường Linh Trung',
    monthlyRent: 3_200_000,
    areaM2: 25,
    maxOccupants: 2,
    furnished: true,
    petsAllowed: false,
    photoUrls: [
      'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1200&q=85',
    ],
  },
  {
    id: 'sample-room-2',
    latitude: 10.781,
    longitude: 106.681,
    title: 'Phòng ấm cúng gần làng đại học',
    description:
      'Phòng ngủ riêng có cửa sổ lớn, nội thất cơ bản và chỗ để xe an toàn. Phù hợp sinh viên hoặc người đi làm.',
    provinceCity: 'TP. Hồ Chí Minh',
    wardCommune: 'Phường 4, Quận 3',
    streetAddress: '8 Nguyễn Đình Chiểu, Phường 4',
    monthlyRent: 2_800_000,
    areaM2: 22,
    maxOccupants: 4,
    roommateWanted: true,
    availableSpots: 1,
    furnished: false,
    petsAllowed: true,
    photoUrls: [
      'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1200&q=85',
      'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1200&q=85',
    ],
  },
  {
    id: 'sample-room-3',
    title: 'Căn hộ nhỏ đầy đủ tiện nghi',
    description:
      'Không gian gọn gàng cho một đến ba người, gần chợ và trạm xe buýt. Có máy giặt và khu bếp riêng.',
    provinceCity: 'TP. Hồ Chí Minh',
    wardCommune: 'Phường Hiệp Bình Chánh, TP. Thủ Đức',
    streetAddress: '45 Quốc lộ 13, Hiệp Bình Chánh',
    monthlyRent: 4_500_000,
    areaM2: 32,
    maxOccupants: 3,
    roommateWanted: true,
    availableSpots: 2,
    furnished: true,
    petsAllowed: true,
    photoUrls: [
      'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=85',
    ],
  },
];
