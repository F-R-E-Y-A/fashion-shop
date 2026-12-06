import { ApiProperty } from '@nestjs/swagger';

export class SearchHintsResponse {
  @ApiProperty({
    type: [String],
    description: 'Cac cau goi y tim kiem co ket qua that trong danh muc hien tai',
  })
  hints!: string[];
}
