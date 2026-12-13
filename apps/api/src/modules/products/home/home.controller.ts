import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { HomeResponse } from './dto/home.response.js';
import { HomeService } from './home.service.js';

@ApiTags('home')
@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  @ApiOperation({
    summary:
      'Trang chủ trong một lời gọi: hero, số liệu, ô dịp, ô danh mục, bộ phối, khối sản phẩm',
    description:
      'Công khai, cache bộ nhớ 60 giây; đổi catalog (bộ phối, ảnh danh mục, sản phẩm) hay cấu hình trang chủ thì lần gọi sau dựng lại (ADR-218).',
  })
  @ApiOkResponse({ type: HomeResponse })
  get(): Promise<HomeResponse> {
    return this.home.get();
  }
}
